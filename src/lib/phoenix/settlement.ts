import {
  DISCRIMINANTS,
  PhoenixAuthError,
  PhoenixHttpClient,
  PhoenixHttpError,
  SwapDirection,
  type Authority,
  type BuildSwapTransactionResponse,
} from "@ellipsis-labs/rise";
import {
  address,
  AccountRole,
  appendTransactionMessageInstructions,
  compileTransaction,
  compressTransactionMessageUsingAddressLookupTables,
  createSolanaRpc,
  createTransactionMessage,
  fetchAddressesForLookupTables,
  getBase64EncodedWireTransaction,
  getAddressEncoder,
  getBase64Encoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
} from "@solana/kit";
import { ASSOCIATED_TOKEN_PROGRAM_ADDRESS, findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { worstSellPrice } from "@/lib/latch/quote";
import { BPS, LAMPORTS_PER_SOL, divCeil } from "@/lib/latch/units";
import type { LatchPhoenixContext } from "./client";
import { toKitInstruction, type ApiInstruction } from "./onboarding";
import { buildWithdrawSolInstructions, type LiveAccount } from "./unlatch";

// Settlement sells just enough of the SOL left in the user's Phoenix account to clear the USDC debt the
// unlatch left behind, then withdraws the rest of the SOL to the wallet, all in one transaction.
//
// Phoenix's swap route (/v1/ix/swap) returns a SwapNative instruction: Phoenix withdraws the SOL to the
// user's wallet, runs venue instructions packed inside its data, deposits the quote that comes out and
// checks the margin did not worsen. Its minAmountOut is the only price protection, so it is decoded from
// the instruction bytes and must cover the whole debt.

export type RpcClient = ReturnType<typeof createSolanaRpc>;

// Extra SOL sold beyond the debt at the worst accepted price, so a slightly worse fill still clears it.
// Whatever is left over stays in the Phoenix account as dollars.
export const SETTLE_BUFFER_BPS = 50n;
// Compute added to Phoenix's own estimate for the withdraw that follows the swap.
export const WITHDRAW_COMPUTE_UNITS = 100_000;
export const MAX_COMPUTE_UNITS = 1_400_000;
// Same cap as onboarding: at most 1 lamport per compute unit, about 0.0014 SOL in all.
export const MAX_MICRO_LAMPORTS_PER_UNIT = 1_000_000n;
const MAX_TRANSACTION_BYTES = 1232;
const MAX_ATA_INSTRUCTIONS = 2;

const COMPUTE_BUDGET_PROGRAM = "ComputeBudget111111111111111111111111111111";
// From the token library rather than typed out, so a mistyped program id cannot slip past the checks.
const ASSOCIATED_TOKEN_PROGRAM: string = ASSOCIATED_TOKEN_PROGRAM_ADDRESS;
const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const TOKEN_PROGRAM: string = TOKEN_PROGRAM_ADDRESS;
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";
const SYSTEM_TRANSFER = 2;
const TOKEN_CLOSE_ACCOUNT = 9;
const TOKEN_SYNC_NATIVE = 17;
const SWAP_NATIVE_ID: readonly number[] = Array.from(DISCRIMINANTS.SWAP_NATIVE);
// Phoenix's helper that creates a temporary token account for its dollar token, which the swap fills and
// a token close returns to the user in the same transaction. Its upgrade authority is Phoenix's root key.
const TEMP_ACCOUNT_PROGRAM = "PrtuqNtGg3ssmMP3mwj4cqzCm1yM69qdjexfgUQTqkL";
const CREATE_TEMP_ACCOUNT_ID: readonly number[] = [0x12, 0x74, 0xd8, 0xbc, 0x83, 0x89, 0xeb, 0x44];

// SwapNative's fixed accounts, before the index arenas and then the venue's accounts.
const SWAP_PROGRAM = 0;
const SWAP_GLOBAL_CONFIG = 2;
const SWAP_PERP_ASSET_MAP = 3;
const SWAP_GLOBAL_VAULT = 4;
const SWAP_SIGNER = 8;
const SWAP_QUOTE_ACCOUNT = 9;
const SWAP_TRADER = 10;
const SWAP_WITHDRAW_QUEUE = 11;
const SWAP_FIXED_ACCOUNTS = 12;

export class SettlementLoginRequired extends Error {
  constructor() {
    super("Phoenix asked for a signed-in session to build the settlement swap");
  }
}

export interface PackedVenueInstruction {
  programIdIndex: number;
  data: Uint8Array;
  accounts: { index: number; isSigner: boolean; isWritable: boolean }[];
}

export interface SwapNativeData {
  direction: number;
  amountIn: bigint;
  minAmountOut: bigint;
  venue: PackedVenueInstruction[];
}

// Layout from the Rise SDK's encodeSwapNative: id (8), direction (u8), amount in (u64), min out (u64),
// then a u32 count of venue instructions, each: program index (u8), data length (u32), data, account
// count (u32), one byte per account: index << 2 | signer << 1 | writable.
export function decodeSwapNative(bytes: ArrayLike<number>): SwapNativeData {
  const data = Uint8Array.from(Array.from(bytes));
  const view = new DataView(data.buffer);
  let at = 0;
  const need = (n: number) => {
    if (at + n > data.length) throw new Error("settlement swap data is truncated");
  };
  const u8 = () => (need(1), data[at++]);
  const u32 = () => (need(4), (at += 4), view.getUint32(at - 4, true));
  const u64 = () => (need(8), (at += 8), view.getBigUint64(at - 8, true));

  need(8);
  if (!SWAP_NATIVE_ID.every((byte, i) => data[i] === byte)) throw new Error("settlement instruction is not a swap");
  at = 8;
  const direction = u8();
  const amountIn = u64();
  const minAmountOut = u64();
  const count = u32();
  if (count > 64) throw new Error("settlement swap has too many venue instructions");
  const venue: PackedVenueInstruction[] = [];
  for (let n = 0; n < count; n += 1) {
    const programIdIndex = u8();
    const length = u32();
    need(length);
    const ixData = data.slice(at, at + length);
    at += length;
    const metas = u32();
    need(metas);
    const accounts = Array.from(data.slice(at, at + metas), (state) => ({
      index: state >> 2,
      isSigner: (state & 0b10) !== 0,
      isWritable: (state & 0b01) !== 0,
    }));
    at += metas;
    venue.push({ programIdIndex, data: ixData, accounts });
  }
  if (at !== data.length) throw new Error("settlement swap data has trailing bytes");
  return { direction, amountIn, minAmountOut, venue };
}

// Lamports to sell so that, even at the worst accepted price, the quote received covers the debt plus
// a small buffer.
export function settlementLamports(debtMicroUsd: bigint, priceMicroUsd: bigint, slippageBps: bigint): bigint {
  if (debtMicroUsd <= 0n) throw new RangeError("there is no debt to settle");
  if (priceMicroUsd <= 0n) throw new RangeError("price must be positive");
  const salePrice = worstSellPrice(priceMicroUsd, slippageBps);
  if (salePrice <= 0n) throw new RangeError("slippage too large");
  return divCeil(debtMicroUsd * (BPS + SETTLE_BUFFER_BPS) * LAMPORTS_PER_SOL, salePrice * BPS);
}

export interface SettlementExpectation {
  authority: string;
  phoenixProgram: string;
  traderAccount: string;
  globalConfig: string;
  perpAssetMap: string;
  globalVault: string;
  withdrawQueue: string;
  // The user's associated token accounts for the quote mint and for wrapped SOL.
  quoteAccount: string;
  wrappedSolAccount: string;
  // Phoenix's dollar token, the only mint a temporary account may be made for.
  quoteMint: string;
  arenas: readonly string[];
  maxLamportsIn: bigint;
  debtMicroUsd: bigint;
}

export interface ValidatedSwap {
  instructions: Instruction[];
  amountIn: bigint;
  minQuoteOut: bigint;
  computeUnitLimit: number | null;
  microLamportsPerUnit: bigint | null;
  // Compute budget settings other than limit and price, kept as Phoenix sent them.
  otherBudget: Instruction[];
  // Token accounts the transaction may create for the user, whose rent the wallet pays up front.
  createdAccounts: string[];
}

const MAX_HEAP_BYTES = 256 * 1024;

function readComputeBudget(data: readonly number[]): { limit?: number; price?: bigint; keep?: boolean } {
  const bytes = Uint8Array.from(data);
  const view = new DataView(bytes.buffer);
  if (bytes[0] === 2 && bytes.length === 5) return { limit: view.getUint32(1, true) };
  if (bytes[0] === 3 && bytes.length === 9) return { price: view.getBigUint64(1, true) };
  // A larger heap (capped at the network maximum) or a loaded-data limit is kept as Phoenix sent it: the
  // swap may need it, and neither costs the user anything.
  if (bytes[0] === 1 && bytes.length === 5 && view.getUint32(1, true) <= MAX_HEAP_BYTES) return { keep: true };
  if (bytes[0] === 4 && bytes.length === 5) return { keep: true };
  throw new Error("settlement contains an unexpected compute budget instruction");
}

function assertAssociatedTokenCreate(ix: ApiInstruction, authority: string): void {
  // Create (no data) or CreateIdempotent ([1]): payer, token account, owner, mint, system, token program.
  const kind = ix.data.length === 0 ? 0 : ix.data.length === 1 ? ix.data[0] : -1;
  if (kind !== 0 && kind !== 1) throw new Error("settlement contains an unexpected token account instruction");
  if (ix.keys[0]?.pubkey !== authority || ix.keys[2]?.pubkey !== authority) {
    throw new Error("settlement creates a token account that is not the user's");
  }
}

// The quote account is the user's own, or the temporary account this transaction created and closes.
function assertSwapNative(ix: ApiInstruction, expected: SettlementExpectation, created: string[], quoteAccount: string): SwapNativeData {
  const keys = ix.keys.map((key) => key.pubkey);
  const fixed: [number, string, string][] = [
    [SWAP_PROGRAM, expected.phoenixProgram, "program"],
    [SWAP_GLOBAL_CONFIG, expected.globalConfig, "global configuration"],
    [SWAP_PERP_ASSET_MAP, expected.perpAssetMap, "asset map"],
    [SWAP_GLOBAL_VAULT, expected.globalVault, "vault"],
    [SWAP_SIGNER, expected.authority, "signer"],
    [SWAP_QUOTE_ACCOUNT, quoteAccount, "quote token account"],
    [SWAP_TRADER, expected.traderAccount, "trader account"],
    [SWAP_WITHDRAW_QUEUE, expected.withdrawQueue, "withdraw queue"],
  ];
  for (const [index, want, name] of fixed) {
    if (keys[index] !== want) throw new Error(`settlement swap uses an unexpected ${name}`);
  }
  expected.arenas.forEach((arena, i) => {
    if (keys[SWAP_FIXED_ACCOUNTS + i] !== arena) throw new Error("settlement swap uses an unexpected trader index");
  });

  const swap = decodeSwapNative(ix.data);
  if (swap.direction !== SwapDirection.Sell) throw new Error("settlement swap does not sell SOL");
  if (swap.amountIn <= 0n || swap.amountIn > expected.maxLamportsIn) {
    throw new Error("settlement swap sells more SOL than the debt needs");
  }
  if (swap.minAmountOut < expected.debtMicroUsd) {
    throw new Error("settlement swap would not clear the debt at its worst price");
  }

  const venueAccounts = keys.slice(SWAP_FIXED_ACCOUNTS + expected.arenas.length);
  // A temporary dollar account is created and closed inside the transaction, so the balance simulation
  // cannot see it. Only Phoenix's helper may write to it; the aggregator Phoenix routes through (it rotates,
  // for example Jupiter or Titan) never touches the account the proceeds land in.
  const usesTempAccount = quoteAccount !== expected.quoteAccount;
  for (const venueIx of swap.venue) {
    const program = venueAccounts[venueIx.programIdIndex];
    if (!program) throw new Error("settlement venue instruction points past its accounts");
    const accounts = venueIx.accounts.map((meta) => {
      const account = venueAccounts[meta.index];
      if (!account) throw new Error("settlement venue instruction points past its accounts");
      if (meta.isSigner && account !== expected.authority) {
        throw new Error("settlement venue instruction needs an unexpected signer");
      }
      if (usesTempAccount && account === quoteAccount && meta.isWritable && program !== TEMP_ACCOUNT_PROGRAM) {
        throw new Error("settlement venue writes to the temporary account outside Phoenix's helper");
      }
      return account;
    });
    assertVenueInstruction(program, venueIx.data, accounts, expected);
    if (program === ASSOCIATED_TOKEN_PROGRAM && accounts[1]) created.push(accounts[1]);
  }
  return swap;
}

// The venue runs with the user's signature, so the programs that could move the user's own SOL or
// tokens directly are held to what wrapping and unwrapping SOL needs. Anything else is the venue's own
// swap program; its effect on the user's SOL and token accounts is checked by simulation.
function assertVenueInstruction(
  program: string,
  data: Uint8Array,
  accounts: string[],
  expected: SettlementExpectation,
): void {
  if (program === expected.phoenixProgram) throw new Error("settlement venue calls back into Phoenix");
  if (program === COMPUTE_BUDGET_PROGRAM) throw new Error("settlement venue sets the compute budget");
  if (program === SYSTEM_PROGRAM) {
    const tag = data.length >= 4 ? new DataView(data.buffer, data.byteOffset).getUint32(0, true) : -1;
    if (tag !== SYSTEM_TRANSFER || accounts[1] !== expected.wrappedSolAccount) {
      throw new Error("settlement venue moves SOL somewhere other than the user's wrapped SOL account");
    }
    return;
  }
  if (program === TOKEN_PROGRAM || program === TOKEN_2022_PROGRAM) {
    if (data[0] === TOKEN_SYNC_NATIVE && data.length === 1) return;
    if (data[0] === TOKEN_CLOSE_ACCOUNT && data.length === 1 && accounts[1] === expected.authority) return;
    throw new Error("settlement venue uses an unexpected token instruction");
  }
  if (program === ASSOCIATED_TOKEN_PROGRAM) {
    assertAssociatedTokenCreate({ programId: program, data: Array.from(data), keys: accounts.map((pubkey) => ({ pubkey, isSigner: false, isWritable: false })) }, expected.authority);
  }
}

// Phoenix's CreateTempAccount, exactly: the user pays, one new account, Phoenix's dollar mint, and the
// system and token programs. Returns the temporary account.
function assertCreateTempAccount(ix: ApiInstruction, expected: SettlementExpectation, created: readonly string[]): string {
  const fail = (): never => {
    throw new Error("settlement creates an unexpected temporary account");
  };
  if (ix.data.length !== CREATE_TEMP_ACCOUNT_ID.length || ix.data.some((byte, i) => byte !== CREATE_TEMP_ACCOUNT_ID[i])) fail();
  if (ix.keys.length !== 5) fail();
  const [payer, temp, mint, system, token] = ix.keys;
  if (payer.pubkey !== expected.authority || !payer.isSigner || !payer.isWritable) fail();
  // Never an account Latch already knows, nor one this transaction creates for another purpose.
  const reserved = [
    expected.authority,
    expected.quoteAccount,
    expected.wrappedSolAccount,
    expected.traderAccount,
    expected.phoenixProgram,
    expected.globalConfig,
    expected.perpAssetMap,
    expected.globalVault,
    expected.withdrawQueue,
    ...expected.arenas,
    ...created,
  ];
  if (temp.isSigner || !temp.isWritable || reserved.includes(temp.pubkey)) fail();
  if (mint.pubkey !== expected.quoteMint || mint.isSigner || mint.isWritable) fail();
  if (system.pubkey !== SYSTEM_PROGRAM || system.isWritable || token.pubkey !== TOKEN_PROGRAM || token.isWritable) fail();
  return temp.pubkey;
}

// A token CloseAccount of the temporary account, its rent going back to the user, who signs as its owner.
function isTempAccountClose(ix: ApiInstruction, temp: string | null, authority: string): boolean {
  if (ix.programId !== TOKEN_PROGRAM || !temp || ix.data.length !== 1 || ix.data[0] !== TOKEN_CLOSE_ACCOUNT) return false;
  const [account, destination, owner, ...rest] = ix.keys;
  return (
    rest.length === 0 &&
    account?.pubkey === temp &&
    account.isWritable &&
    destination?.pubkey === authority &&
    destination.isWritable &&
    owner?.pubkey === authority &&
    owner.isSigner
  );
}

// The user's wallet signs this, so only these are accepted: compute budget settings (replaced later),
// creating the user's own token account, Phoenix's temporary dollar account (created before the swap and
// closed back to the user after it), and exactly one Phoenix SwapNative that sells at most the SOL asked
// for, guarantees at least the debt back, and runs only on the user's accounts. No instruction may need a
// signer other than the user.
export function assertSettlementSwap(instructions: ApiInstruction[], expected: SettlementExpectation): ValidatedSwap {
  let swap: SwapNativeData | null = null;
  let computeUnitLimit: number | null = null;
  let microLamportsPerUnit: bigint | null = null;
  let ataCount = 0;
  const kept: Instruction[] = [];
  const otherBudget: Instruction[] = [];
  const createdAccounts: string[] = [];
  let tempAccount: string | null = null;
  let tempClosed = false;

  for (const ix of instructions) {
    const stranger = ix.keys.find((key) => key.isSigner && key.pubkey !== expected.authority);
    if (stranger) throw new Error(`settlement needs an unexpected signer: ${stranger.pubkey}`);

    if (ix.programId === TEMP_ACCOUNT_PROGRAM) {
      if (tempAccount) throw new Error("settlement creates more than one temporary account");
      if (swap) throw new Error("settlement creates a temporary account after the swap");
      tempAccount = assertCreateTempAccount(ix, expected, createdAccounts);
      createdAccounts.push(tempAccount);
      kept.push(toKitInstruction(ix));
      continue;
    }
    if (isTempAccountClose(ix, tempAccount, expected.authority)) {
      if (!swap || tempClosed) throw new Error("settlement closes the temporary account out of order");
      tempClosed = true;
      kept.push(toKitInstruction(ix));
      continue;
    }
    // Any other close of the temporary account sends its rent, or its control, somewhere else.
    if (tempAccount && ix.keys[0]?.pubkey === tempAccount && (ix.programId === TOKEN_PROGRAM || ix.programId === TOKEN_2022_PROGRAM)) {
      throw new Error("settlement closes the temporary account to someone other than the user");
    }

    if (ix.programId === COMPUTE_BUDGET_PROGRAM) {
      const setting = readComputeBudget(ix.data);
      if (setting.limit !== undefined) computeUnitLimit = setting.limit;
      if (setting.price !== undefined) microLamportsPerUnit = setting.price;
      if (setting.keep) otherBudget.push(toKitInstruction(ix));
      continue;
    }
    if (ix.programId === ASSOCIATED_TOKEN_PROGRAM) {
      assertAssociatedTokenCreate(ix, expected.authority);
      ataCount += 1;
      if (ataCount > MAX_ATA_INSTRUCTIONS) throw new Error("settlement creates too many token accounts");
      if (swap) throw new Error("settlement creates a token account after the swap");
      if (ix.keys[1]) createdAccounts.push(ix.keys[1].pubkey);
      kept.push(toKitInstruction(ix));
      continue;
    }
    if (ix.programId === expected.phoenixProgram) {
      if (swap) throw new Error("settlement contains more than one swap");
      swap = assertSwapNative(ix, expected, createdAccounts, tempAccount ?? expected.quoteAccount);
      kept.push(toKitInstruction(ix));
      continue;
    }
    throw new Error(`settlement instruction targets an unexpected program: ${ix.programId}`);
  }

  if (!swap) throw new Error("settlement contains no swap");
  if (tempAccount && !tempClosed) throw new Error("settlement leaves its temporary account open");
  return {
    instructions: kept,
    amountIn: swap.amountIn,
    minQuoteOut: swap.minAmountOut,
    computeUnitLimit,
    microLamportsPerUnit,
    otherBudget,
    createdAccounts: [...new Set(createdAccounts)],
  };
}

function u32le(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

function u64le(value: bigint): number[] {
  return Array.from({ length: 8 }, (_, i) => Number((value >> BigInt(8 * i)) & 0xffn));
}

// Phoenix's estimate covers only the swap, so the withdraw's compute is added and Phoenix's priority
// price is kept, capped.
// With a priority price but no estimate, the limit is set to the maximum explicitly: the runtime's
// default limit would make the fee paid smaller than the fee allowed for in the simulation check.
export function computeBudgetInstructions(swapUnits: number | null, microLamportsPerUnit: bigint | null): Instruction[] {
  const program = address(COMPUTE_BUDGET_PROGRAM);
  const out: Instruction[] = [];
  const price = priorityPrice(microLamportsPerUnit);
  if ((swapUnits && swapUnits > 0) || price > 0n) {
    out.push({ programAddress: program, data: Uint8Array.from([2, ...u32le(computeUnits(swapUnits))]) });
  }
  if (price > 0n) out.push({ programAddress: program, data: Uint8Array.from([3, ...u64le(price)]) });
  return out;
}

// What the priority fee costs: the capped price over the limit computeBudgetInstructions sets.
export function maxPriorityFeeLamports(swapUnits: number | null, microLamportsPerUnit: bigint | null): bigint {
  const price = priorityPrice(microLamportsPerUnit);
  if (price === 0n) return 0n;
  return divCeil(BigInt(computeUnits(swapUnits)) * price, 1_000_000n);
}

function computeUnits(swapUnits: number | null): number {
  return swapUnits && swapUnits > 0 ? Math.min(MAX_COMPUTE_UNITS, swapUnits + WITHDRAW_COMPUTE_UNITS) : MAX_COMPUTE_UNITS;
}

function priorityPrice(microLamportsPerUnit: bigint | null): bigint {
  if (!microLamportsPerUnit || microLamportsPerUnit <= 0n) return 0n;
  return microLamportsPerUnit > MAX_MICRO_LAMPORTS_PER_UNIT ? MAX_MICRO_LAMPORTS_PER_UNIT : microLamportsPerUnit;
}

export interface SettlementPlan {
  instructions: Instruction[];
  lookupTables: Address[];
  lamportsIn: bigint;
  minQuoteOut: bigint;
  withdrawLamports: bigint;
  // Token accounts whose balance and authorities the simulation checks: quote first, then wrapped SOL.
  tokenAccounts: Address[];
  // Every other account the transaction can write to. None may be a token account the user controls.
  writableAccounts: Address[];
  // Token accounts the transaction may create for the user, and the most its priority fee can cost.
  createdAccounts: Address[];
  priorityFeeLamports: bigint;
  venue: string;
}

function writableAccountsOf(instructions: Instruction[], skip: readonly string[]): Address[] {
  const out = new Set<Address>();
  for (const ix of instructions) {
    for (const meta of ix.accounts ?? []) {
      const writable = meta.role === AccountRole.WRITABLE || meta.role === AccountRole.WRITABLE_SIGNER;
      if (writable && !skip.includes(meta.address)) out.add(meta.address);
    }
  }
  return [...out];
}

async function userTokenAccount(owner: Authority, mint: string): Promise<Address> {
  const [ata] = await findAssociatedTokenPda({ owner, mint: address(mint), tokenProgram: address(TOKEN_PROGRAM) });
  return ata;
}

function isLoginRequired(error: unknown): boolean {
  // The SDK also raises PhoenixAuthError for timeouts, network errors and rate limits; those are not a
  // missing sign-in.
  if (error instanceof PhoenixAuthError) {
    return error.code === "no_auth_session" || error.status === 401 || error.status === 403;
  }
  return error instanceof PhoenixHttpError && (error.status === 401 || error.status === 403);
}

function rejectUnless<T>(work: () => T): T {
  try {
    return work();
  } catch (error) {
    throw new SettlementRejected(error instanceof Error ? error.message : String(error), { cause: error });
  }
}

function hex(data: readonly number[] | Uint8Array): string {
  return Array.from(data, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// The whole answer, readable in a log line: each instruction's program, accounts with their signer and
// writable flags, and data in hex, plus what Latch expected the user's token accounts to be.
export function describeSwapResponse(response: BuildSwapTransactionResponse, expected: Record<string, string>) {
  return {
    venue: response.venue,
    amountInAtoms: response.amountInAtoms,
    lookupTables: response.addressLookupTableAddresses,
    expected,
    instructions: response.instructions.map((ix) => ({
      program: ix.programId,
      accounts: ix.keys.map((key) => `${key.pubkey}${key.isSigner ? " signer" : ""}${key.isWritable ? " writable" : ""}`),
      data: hex(ix.data),
    })),
  };
}

function rejectUnlessLogged<T>(response: BuildSwapTransactionResponse, expected: Record<string, string>, work: () => T): T {
  try {
    return rejectUnless(work);
  } catch (error) {
    console.warn("Settlement swap refused. Phoenix answered:", JSON.stringify(describeSwapResponse(response, expected)));
    throw error;
  }
}

// Asks Phoenix's swap route for the swap, validates it, and appends the withdraw of every lamport the
// swap does not sell. Phoenix's own unsigned transaction is not used: the swap and withdraw are signed
// together so the SOL comes back with one approval.
// `phoenixAccessToken`: the user's own Phoenix sign-in, which Phoenix's swap route requires. It is used
// for this one request and never kept.
export async function planSettlement(
  ctx: LatchPhoenixContext,
  authority: Authority,
  live: LiveAccount,
  priceMicroUsd: bigint,
  slippageBps: bigint,
  phoenixAccessToken?: string,
): Promise<SettlementPlan> {
  const lamports = settlementLamports(live.debtMicroUsd, priceMicroUsd, slippageBps);
  if (lamports > live.nativeSolLamports) {
    throw new RangeError("The SOL left in your Phoenix account is worth less than the fee owed, so it cannot be settled here.");
  }
  if (lamports > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("swap amount too large");

  const api = phoenixAccessToken
    ? new PhoenixHttpClient({
        apiUrl: ctx.apiUrl,
        extraHeaders: () => ({ Authorization: `Bearer ${phoenixAccessToken}` }),
        // A one-off client: fail fast on a rate limit rather than wait it out alone.
        rateLimitRetry: false,
      })
    : ctx.phoenix.api;
  let response: BuildSwapTransactionResponse;
  try {
    response = await api.collateral().buildSwapTransaction({
      authority,
      assetIn: "sol",
      assetOut: "quote",
      amountAtoms: Number(lamports),
      slippageBps: Number(slippageBps),
      traderSubaccountIndex: 0,
      feePayer: authority,
      transactionVersion: 0,
    });
  } catch (error) {
    if (isLoginRequired(error)) throw new SettlementLoginRequired();
    if (error instanceof PhoenixHttpError) {
      throw new SettlementRejected(`Phoenix's swap route answered HTTP ${error.status}`, { cause: error });
    }
    throw error;
  }

  const { exchange } = await ctx.phoenix.exchange.ready();
  const { phoenixProgramAddress, globalConfigurationAddress } = ctx.instructions.addresses;
  const [quoteAccount, wrappedSolAccount] = await Promise.all([
    userTokenAccount(authority, exchange.canonicalMint),
    userTokenAccount(authority, WRAPPED_SOL_MINT),
  ]);
  // Anything Phoenix returns that fails these checks is refused as a whole, never partly used. A refused
  // answer is logged in full (it is public transaction data, nothing from the sign-in), so a change in
  // Phoenix's swap shape can be studied from a real answer rather than guessed at.
  const swap = rejectUnlessLogged(response, { quoteAccount, wrappedSolAccount, canonicalMint: exchange.canonicalMint }, () => assertSettlementSwap(response.instructions, {
    authority,
    phoenixProgram: phoenixProgramAddress,
    traderAccount: live.traderAccount,
    globalConfig: globalConfigurationAddress,
    perpAssetMap: exchange.perpAssetMap,
    globalVault: exchange.globalVault,
    withdrawQueue: exchange.withdrawQueue,
    quoteAccount,
    wrappedSolAccount,
    quoteMint: exchange.canonicalMint,
    arenas: [...exchange.globalTraderIndex, ...exchange.activeTraderBuffer],
    maxLamportsIn: lamports,
    debtMicroUsd: live.debtMicroUsd,
  }));
  const lookupTables = rejectUnless(() => response.addressLookupTableAddresses.map((table) => address(table)));

  const withdrawLamports = live.nativeSolLamports - swap.amountIn;
  const withdraw = await buildWithdrawSolInstructions(ctx, authority, withdrawLamports);
  const swapUnits = swap.computeUnitLimit ?? response.computeUnitLimit;
  const budget = computeBudgetInstructions(swapUnits, swap.microLamportsPerUnit);
  const instructions = [...budget, ...swap.otherBudget, ...swap.instructions, ...withdraw];
  return {
    instructions,
    lookupTables,
    lamportsIn: swap.amountIn,
    minQuoteOut: swap.minQuoteOut,
    withdrawLamports,
    tokenAccounts: [quoteAccount, wrappedSolAccount],
    writableAccounts: writableAccountsOf(instructions, [authority, quoteAccount, wrappedSolAccount]),
    createdAccounts: swap.createdAccounts.map((account) => address(account)),
    priorityFeeLamports: maxPriorityFeeLamports(swapUnits, swap.microLamportsPerUnit),
    venue: response.venue,
  };
}

export class SettlementTooLarge extends Error {
  constructor(readonly bytes: number) {
    super(`settlement transaction is ${bytes} of ${MAX_TRANSACTION_BYTES} bytes`);
  }
}

// Compiles the settlement for the user's wallet, compressing accounts through Phoenix's lookup tables,
// and refuses a transaction too large for Solana.
export async function compileSettlement(rpc: RpcClient, feePayer: Authority, plan: SettlementPlan) {
  const [{ value: blockhash }, tables] = await Promise.all([
    rpc.getLatestBlockhash().send(),
    plan.lookupTables.length ? fetchAddressesForLookupTables(plan.lookupTables, rpc) : Promise.resolve({}),
  ]);
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(plan.instructions, m),
  );
  const transaction = getBase64EncodedWireTransaction(
    compileTransaction(compressTransactionMessageUsingAddressLookupTables(message, tables)),
  );
  const bytes = getBase64Encoder().encode(transaction).length;
  if (bytes > MAX_TRANSACTION_BYTES) throw new SettlementTooLarge(bytes);
  return { transaction, lastValidBlockHeight: blockhash.lastValidBlockHeight };
}

export class SettlementRejected extends Error {}

// Rent for a 165-byte token account, and the base fee for the one signature.
export const TOKEN_ACCOUNT_RENT_LAMPORTS = 2_039_280n;
export const SIGNATURE_FEE_LAMPORTS = 5_000n;

export class SettlementNeedsSol extends Error {
  constructor(
    readonly neededLamports: bigint,
    readonly walletLamports: bigint,
  ) {
    super(`settlement needs ${neededLamports} lamports up front, the wallet holds ${walletLamports}`);
  }
}

// The fee and the rent of any token account the transaction creates are paid from the wallet before the
// SOL comes back, so a wallet holding only a small reserve may not cover them. That is the user's to fix,
// not a passing failure, so it is checked before simulating.
export async function assertWalletCoversSettlement(
  rpc: RpcClient,
  authority: Address,
  plan: Pick<SettlementPlan, "createdAccounts" | "priorityFeeLamports">,
): Promise<void> {
  const { value } = await rpc
    .getMultipleAccounts([authority, ...plan.createdAccounts], { encoding: "base64", commitment: "confirmed" })
    .send();
  const missing = BigInt(value.slice(1).filter((account) => !account).length);
  const needed = SIGNATURE_FEE_LAMPORTS + plan.priorityFeeLamports + missing * TOKEN_ACCOUNT_RENT_LAMPORTS;
  const wallet = value[0] ? BigInt(value[0].lamports) : 0n;
  if (wallet < needed) throw new SettlementNeedsSol(needed, wallet);
}

// SPL token account layout: owner at 32..64, amount at 64, delegate option at 72..108, close authority
// option at 129..165. Token-2022 accounts share this base layout.
const TOKEN_OWNER = [32, 64] as const;
const TOKEN_AMOUNT = 64;
const TOKEN_DELEGATE = [72, 108] as const;
const TOKEN_CLOSE_AUTHORITY = [129, 165] as const;
const TOKEN_ACCOUNT_BYTES = 165;
// getMultipleAccounts and the simulation's account list take at most 100 addresses.
const MAX_WATCHED_ACCOUNTS = 100;

interface AccountState {
  lamports: bigint;
  owner: string;
  data: Uint8Array;
}

type RpcAccount = { lamports: bigint | number; owner?: string; data: unknown } | null | undefined;

function readState(account: RpcAccount): AccountState | null {
  if (!account) return null;
  const encoded = Array.isArray(account.data) ? String(account.data[0]) : "";
  return {
    lamports: BigInt(account.lamports),
    owner: String(account.owner ?? ""),
    data: Uint8Array.from(getBase64Encoder().encode(encoded)),
  };
}

function sameBytes(a: Uint8Array, b: Uint8Array, [from, to]: readonly [number, number]): boolean {
  for (let i = from; i < to; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

function tokenAmount(state: AccountState): bigint {
  if (state.data.length < TOKEN_ACCOUNT_BYTES) throw new SettlementRejected("token account is not readable");
  return new DataView(state.data.buffer, state.data.byteOffset).getBigUint64(TOKEN_AMOUNT, true);
}

function holds(data: Uint8Array, at: number, key: Uint8Array): boolean {
  for (let i = 0; i < key.length; i += 1) if (data[at + i] !== key[i]) return false;
  return true;
}

// A token account the user's signature can spend, delegate or close: the user owns it, is its delegate,
// or is its close authority.
function userControlsToken(state: AccountState, authority: Address): boolean {
  if (state.owner !== TOKEN_PROGRAM && state.owner !== TOKEN_2022_PROGRAM) return false;
  if (state.data.length < TOKEN_ACCOUNT_BYTES) return false;
  const key = Uint8Array.from(getAddressEncoder().encode(authority));
  const optionSet = (at: number) => state.data[at] === 1 && state.data[at + 1] === 0 && state.data[at + 2] === 0 && state.data[at + 3] === 0;
  return (
    holds(state.data, TOKEN_OWNER[0], key) ||
    (optionSet(TOKEN_DELEGATE[0]) && holds(state.data, TOKEN_DELEGATE[0] + 4, key)) ||
    (optionSet(TOKEN_CLOSE_AUTHORITY[0]) && holds(state.data, TOKEN_CLOSE_AUTHORITY[0] + 4, key))
  );
}

async function readAccounts(rpc: RpcClient, addresses: readonly Address[]) {
  if (addresses.length > MAX_WATCHED_ACCOUNTS) throw new SettlementRejected("settlement touches too many accounts to check");
  return rpc.getMultipleAccounts([...addresses], { encoding: "base64", commitment: "confirmed" }).send();
}

// The venue's own program runs with the user's signature, and only the user's quote and wrapped SOL token
// accounts have any reason to be written. So the transaction may not write to any other token account the
// user controls: the venue could otherwise spend it, and no balance check would be looking.
export async function assertNoOtherUserTokenAccounts(
  rpc: RpcClient,
  authority: Address,
  writableAccounts: readonly Address[],
): Promise<void> {
  if (writableAccounts.length === 0) return;
  const { value } = await readAccounts(rpc, writableAccounts);
  value.forEach((account, i) => {
    const state = readState(account as RpcAccount);
    if (state && userControlsToken(state, authority)) {
      throw new SettlementRejected(`settlement writes to another of the user's token accounts: ${writableAccounts[i]}`);
    }
  });
}

// The venue instructions inside the swap come from Phoenix and run with the user's signature, so before
// the user is asked to sign, the whole transaction is simulated against state no older than the balances
// it is compared with. It must succeed; the wallet must end with at least its balance plus the SOL
// withdrawn (plus the SOL of any watched token account that was closed), less a small fee allowance; and
// no token account of the user's that the transaction can write to may lose tokens or change owner,
// delegate or close authority. tokenAccounts lists the quote account first, then wrapped SOL; the other
// writable accounts are checked whenever they turn out to be the user's.
export async function assertSettlementSimulation(
  rpc: RpcClient,
  authority: Authority,
  transaction: string,
  withdrawLamports: bigint,
  tokenAccounts: readonly Address[],
  writableAccounts: readonly Address[],
  // What the transaction may legitimately cost the wallet, and nothing more: the base fee, Latch's own
  // priority fee, and the rent of accounts it was checked to create that still exist afterwards.
  costs: { createdAccounts: readonly Address[]; priorityFeeLamports: bigint },
): Promise<void> {
  const others = [...writableAccounts, ...costs.createdAccounts].filter(
    (account, i, all) => account !== authority && !tokenAccounts.includes(account) && all.indexOf(account) === i,
  );
  const watched = [authority, ...tokenAccounts, ...others];
  const before = await readAccounts(rpc, watched);
  const { value } = await rpc
    .simulateTransaction(transaction as Parameters<RpcClient["simulateTransaction"]>[0], {
      encoding: "base64",
      sigVerify: false,
      replaceRecentBlockhash: true,
      commitment: "confirmed",
      minContextSlot: before.context.slot,
      accounts: { addresses: watched, encoding: "base64" },
    })
    .send();
  if (value.err) {
    console.error("settlement simulation failed", value.err, value.logs?.slice(-10));
    throw new SettlementRejected("settlement transaction failed in simulation");
  }
  const pre = before.value.map((account) => readState(account as RpcAccount));
  const post = (value.accounts ?? []).map((account) => readState(account as RpcAccount));
  const walletBefore = pre[0];
  const walletAfter = post[0];
  if (!walletBefore || !walletAfter) throw new SettlementRejected("simulation did not report the wallet");

  let refunded = 0n;
  for (let i = 1; i < watched.length; i += 1) {
    const was = pre[i];
    const now = post[i];
    if (!was) continue;
    const known = i <= tokenAccounts.length;
    if (!known && !userControlsToken(was, authority)) continue;
    if (!now) {
      if (i === 1) throw new SettlementRejected("settlement closes the user's quote token account");
      // A closed token account must pay its SOL back to the wallet, which the check below requires.
      refunded += was.lamports;
      continue;
    }
    if (tokenAmount(now) < tokenAmount(was)) throw new SettlementRejected("settlement takes tokens from the user");
    for (const range of [TOKEN_OWNER, TOKEN_DELEGATE, TOKEN_CLOSE_AUTHORITY]) {
      if (!sameBytes(was.data, now.data, range)) {
        throw new SettlementRejected("settlement changes who controls the user's token account");
      }
    }
  }

  // Rent the wallet paid into accounts the checks allowed it to create and that the transaction kept open,
  // at most one token account's rent each. Anything created and closed again costs nothing overall, and
  // an idempotent create of an account that already existed costs nothing at all.
  let rentKept = 0n;
  for (const created of costs.createdAccounts) {
    const i = watched.indexOf(created);
    const now = post[i];
    if (now && !pre[i]) rentKept += now.lamports < TOKEN_ACCOUNT_RENT_LAMPORTS ? now.lamports : TOKEN_ACCOUNT_RENT_LAMPORTS;
  }
  const maxCost = SIGNATURE_FEE_LAMPORTS + costs.priorityFeeLamports + rentKept;
  if (walletAfter.lamports < walletBefore.lamports + withdrawLamports + refunded - maxCost) {
    throw new SettlementRejected("settlement would take more SOL from the wallet than expected");
  }
}
