import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  compressTransactionMessageUsingAddressLookupTables,
  createTransactionMessage,
  fetchAddressesForLookupTables,
  getAddressEncoder,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
} from "@solana/kit";
import { ASSOCIATED_TOKEN_PROGRAM_ADDRESS, findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { BPS, divCeil } from "@/lib/latch/units";
import { toKitInstruction, type ApiInstruction } from "@/lib/phoenix/onboarding";
import { SIGNATURE_FEE_LAMPORTS, TOKEN_ACCOUNT_RENT_LAMPORTS, type RpcClient } from "@/lib/phoenix/settlement";
import { SWAP_VARIANT_FIELDS, type SwapField } from "./jupiter-route-layout";

// Staking swaps SOL for a staked SOL token (see tokens.ts) through Jupiter, and unstaking swaps it back.
// Jupiter builds the instructions; Latch checks every one of them, rebuilds the compute budget itself,
// and simulates the whole transaction before the user is asked to sign. Anything that fails a check is
// refused whole.

export type StakeDirection = "stake" | "unstake";

export const JUPITER_PROGRAM = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";
export const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";
const COMPUTE_BUDGET_PROGRAM = "ComputeBudget111111111111111111111111111111";
const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const TOKEN_PROGRAM: string = TOKEN_PROGRAM_ADDRESS;
const ASSOCIATED_TOKEN_PROGRAM: string = ASSOCIATED_TOKEN_PROGRAM_ADDRESS;
const SYSTEM_TRANSFER = 2;
const TOKEN_CLOSE_ACCOUNT = 9;
const TOKEN_SYNC_NATIVE = 17;
const MAX_TRANSACTION_BYTES = 1232;
export const MAX_COMPUTE_UNITS = 1_400_000;
const MAX_HEAP_BYTES = 256 * 1024;
// The most the priority fee may cost, whatever Jupiter suggests: 0.0001 SOL.
export const MAX_PRIORITY_FEE_LAMPORTS = 100_000n;

// Jupiter's two exact-in routes, by their Anchor discriminators. After the route plan both carry the
// same arguments: in amount (u64), quoted out amount (u64), slippage in bps (u16), platform fee in bps (u8).
const ROUTE = [0xe5, 0x17, 0xcb, 0x97, 0x7a, 0xe3, 0xad, 0x2a];
const SHARED_ACCOUNTS_ROUTE = [0xc1, 0x20, 0x9b, 0x33, 0x41, 0xd6, 0x9c, 0x81];
const ROUTE_TAIL_BYTES = 19;
const MAX_ROUTE_STEPS = 16;

export interface JupiterInstruction {
  programId: string;
  accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[];
  data: string;
}

export interface JupiterSwapInstructions {
  tokenLedgerInstruction?: JupiterInstruction | null;
  computeBudgetInstructions?: JupiterInstruction[];
  setupInstructions?: JupiterInstruction[];
  swapInstruction: JupiterInstruction;
  cleanupInstruction?: JupiterInstruction | null;
  otherInstructions?: JupiterInstruction[];
  addressLookupTableAddresses?: string[];
  computeUnitLimit?: number;
}

export interface StakeAccounts {
  authority: string;
  // The user's own associated token accounts for wrapped SOL and for the staked token.
  wrappedSolAccount: string;
  tokenAccount: string;
  // The staked token's mint.
  tokenMint: string;
}

export interface StakeExpectation extends StakeAccounts {
  direction: StakeDirection;
  // Lamports staked, or token atoms unstaked.
  amountIn: bigint;
  // The least the swap must guarantee back, from the pool's own rate (see minAcceptableOut).
  minOut: bigint;
  maxSlippageBps: bigint;
}

export interface RouteData {
  kind: "route" | "shared";
  inAmount: bigint;
  quotedOutAmount: bigint;
  slippageBps: bigint;
  platformFeeBps: number;
}

export interface ValidatedStakeSwap {
  instructions: Instruction[];
  // What the swap instruction itself guarantees at its worst, enforced on chain by Jupiter.
  guaranteedOut: bigint;
  computeUnitLimit: number | null;
  microLamportsPerUnit: bigint | null;
  otherBudget: Instruction[];
  // Token accounts the transaction may create for the user.
  createdAccounts: string[];
}

export class StakeRejected extends Error {}

export async function stakeAccounts(authority: string, tokenMint: string): Promise<StakeAccounts> {
  const ata = async (mint: string) =>
    (await findAssociatedTokenPda({ owner: address(authority), mint: address(mint), tokenProgram: address(TOKEN_PROGRAM) }))[0];
  const [wrappedSolAccount, tokenAccount] = await Promise.all([ata(WRAPPED_SOL_MINT), ata(tokenMint)]);
  return { authority, wrappedSolAccount, tokenAccount, tokenMint };
}

export function sides(direction: StakeDirection, accounts: StakeAccounts) {
  return direction === "stake"
    ? { source: accounts.wrappedSolAccount, destination: accounts.tokenAccount, inMint: WRAPPED_SOL_MINT, outMint: accounts.tokenMint }
    : { source: accounts.tokenAccount, destination: accounts.wrappedSolAccount, inMint: accounts.tokenMint, outMint: WRAPPED_SOL_MINT };
}

function bytesOf(data: string): number[] {
  if (typeof data !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) throw new Error("instruction data is not base64");
  return Array.from(getBase64Encoder().encode(data));
}

export function toApiInstruction(ix: JupiterInstruction): ApiInstruction {
  if (!ix || typeof ix.programId !== "string" || !Array.isArray(ix.accounts)) throw new Error("instruction is malformed");
  return { programId: ix.programId, data: bytesOf(ix.data), keys: ix.accounts };
}

function startsWith(data: readonly number[], prefix: readonly number[]): boolean {
  return prefix.every((byte, i) => data[i] === byte);
}

// Reads a route the way Jupiter's program does: the whole route plan step by step, then the amounts
// right after it. Anchor ignores bytes after the arguments, so the amounts are never read from the end:
// a route padded with a second, friendlier set of amounts would otherwise pass the checks while the
// program used the first. Any byte left over, or a step Latch cannot size, refuses the route.
export function decodeRoute(data: readonly number[]): RouteData {
  const kind = startsWith(data, ROUTE) ? "route" : startsWith(data, SHARED_ACCOUNTS_ROUTE) ? "shared" : null;
  if (!kind) throw new Error("swap is not one of Jupiter's exact-in routes");
  const bytes = Uint8Array.from(data);
  const view = new DataView(bytes.buffer);
  let at = 8 + (kind === "shared" ? 1 : 0);
  const take = (n: number) => {
    if (at + n > bytes.length) throw new Error("swap data is truncated");
    at += n;
    return at - n;
  };
  const u32 = () => view.getUint32(take(4), true);
  const skipField = (field: SwapField) => {
    if (typeof field === "number") take(field);
    else if (field === "bytes") take(u32());
    else if (field === "slices") take(u32() * 2);
    else {
      const tag = bytes[take(1)];
      if (tag > 1) throw new Error("swap data has an invalid option");
      if (tag === 1) skipField(field === "option1" ? 1 : "slices");
    }
  };

  const steps = u32();
  if (steps === 0 || steps > MAX_ROUTE_STEPS) throw new Error("swap has an unexpected number of steps");
  for (let n = 0; n < steps; n += 1) {
    const fields = SWAP_VARIANT_FIELDS[bytes[take(1)]];
    if (!fields) throw new Error("swap uses a route step Latch cannot read");
    fields.forEach(skipField);
    take(3); // percent, input index, output index
  }
  const tail = take(ROUTE_TAIL_BYTES);
  if (at !== bytes.length) throw new Error("swap data has trailing bytes");
  return {
    kind,
    inAmount: view.getBigUint64(tail, true),
    quotedOutAmount: view.getBigUint64(tail + 8, true),
    slippageBps: BigInt(view.getUint16(tail + 16, true)),
    platformFeeBps: bytes[tail + 18],
  };
}

// What Jupiter's route enforces on chain at its worst: the quoted amount less the slippage, rounded down.
export function routeMinimumOut(route: Pick<RouteData, "quotedOutAmount" | "slippageBps">): bigint {
  return (route.quotedOutAmount * (BPS - route.slippageBps)) / BPS;
}

// Account positions from Jupiter's program interface.
// route: token program, user (signer), user source, user destination, optional destination (the program id
// when unused), destination mint, optional platform fee account, event authority, program, then the legs.
// shared_accounts_route: token program, program authority, user (signer), user source, program source,
// program destination, user destination, source mint, destination mint, platform fee account, token-2022
// program, event authority, program, then the legs.
function assertRouteAccounts(ix: ApiInstruction, route: RouteData, expected: StakeExpectation): void {
  const keys = ix.keys.map((key) => key.pubkey);
  const { source, destination, inMint, outMint } = sides(expected.direction, expected);
  const fail = (what: string): never => {
    throw new Error(`swap uses an unexpected ${what}`);
  };
  if (keys[0] !== TOKEN_PROGRAM) fail("token program");
  if (route.kind === "route") {
    if (keys[1] !== expected.authority || !ix.keys[1].isSigner) fail("signer");
    if (keys[2] !== source) fail("source account");
    if (keys[3] !== destination) fail("destination account");
    // An optional destination would send the proceeds there instead of the user's account.
    if (keys[4] !== JUPITER_PROGRAM && keys[4] !== destination) fail("payout account");
    if (keys[5] !== outMint) fail("destination mint");
    if (keys[6] !== JUPITER_PROGRAM) fail("platform fee account");
    if (keys[8] !== JUPITER_PROGRAM) fail("program account");
  } else {
    if (keys[2] !== expected.authority || !ix.keys[2]?.isSigner) fail("signer");
    if (keys[3] !== source) fail("source account");
    if (keys[6] !== destination) fail("destination account");
    if (keys[7] !== inMint) fail("source mint");
    if (keys[8] !== outMint) fail("destination mint");
    if (keys[9] !== JUPITER_PROGRAM) fail("platform fee account");
    if (keys[12] !== JUPITER_PROGRAM) fail("program account");
  }
}

function readComputeBudget(data: readonly number[]): { limit?: number; price?: bigint; keep?: boolean } {
  const bytes = Uint8Array.from(data);
  const view = new DataView(bytes.buffer);
  if (bytes[0] === 2 && bytes.length === 5) return { limit: view.getUint32(1, true) };
  if (bytes[0] === 3 && bytes.length === 9) return { price: view.getBigUint64(1, true) };
  if (bytes[0] === 1 && bytes.length === 5 && view.getUint32(1, true) <= MAX_HEAP_BYTES) return { keep: true };
  if (bytes[0] === 4 && bytes.length === 5) return { keep: true };
  throw new Error("swap contains an unexpected compute budget instruction");
}

// Create or CreateIdempotent of the user's own token account for wrapped SOL or the staked token, paid by the user.
function assertAccountCreate(ix: ApiInstruction, expected: StakeExpectation): string {
  const kind = ix.data.length === 0 ? 0 : ix.data.length === 1 ? ix.data[0] : -1;
  if (kind !== 0 && kind !== 1) throw new Error("swap contains an unexpected token account instruction");
  const [payer, account, owner, mint, system, token] = ix.keys.map((key) => key.pubkey);
  if (ix.keys.length !== 6 || payer !== expected.authority || owner !== expected.authority) {
    throw new Error("swap creates a token account that is not the user's");
  }
  const allowed =
    (mint === WRAPPED_SOL_MINT && account === expected.wrappedSolAccount) || (mint === expected.tokenMint && account === expected.tokenAccount);
  if (!allowed || system !== SYSTEM_PROGRAM || token !== TOKEN_PROGRAM) throw new Error("swap creates an unexpected token account");
  return account;
}

// Staking wraps exactly the SOL being staked into the user's own wrapped SOL account, and nothing else.
function assertWrap(ix: ApiInstruction, expected: StakeExpectation): void {
  if (expected.direction !== "stake") throw new Error("unstaking moves SOL, which it never needs to");
  const data = Uint8Array.from(ix.data);
  if (data.length !== 12 || new DataView(data.buffer).getUint32(0, true) !== SYSTEM_TRANSFER) {
    throw new Error("swap contains an unexpected system instruction");
  }
  const [from, to] = ix.keys;
  if (ix.keys.length !== 2 || from.pubkey !== expected.authority || to.pubkey !== expected.wrappedSolAccount) {
    throw new Error("swap moves SOL somewhere other than the user's wrapped SOL account");
  }
  if (new DataView(data.buffer).getBigUint64(4, true) !== expected.amountIn) throw new Error("swap wraps a different amount of SOL");
}

function isSyncNative(ix: ApiInstruction, expected: StakeExpectation): boolean {
  return (
    ix.programId === TOKEN_PROGRAM &&
    ix.data.length === 1 &&
    ix.data[0] === TOKEN_SYNC_NATIVE &&
    ix.keys.length === 1 &&
    ix.keys[0].pubkey === expected.wrappedSolAccount
  );
}

// Unwrapping: the user's wrapped SOL account closed, every lamport going back to the user.
function isUnwrap(ix: ApiInstruction, expected: StakeExpectation): boolean {
  if (ix.programId !== TOKEN_PROGRAM || ix.data.length !== 1 || ix.data[0] !== TOKEN_CLOSE_ACCOUNT || ix.keys.length !== 3) return false;
  const [account, destination, owner] = ix.keys;
  return account.pubkey === expected.wrappedSolAccount && destination.pubkey === expected.authority && owner.pubkey === expected.authority;
}

// The user's wallet signs this, so only these are accepted: compute budget settings (rebuilt later),
// creating the user's own wrapped SOL or staked token account, wrapping exactly the SOL being staked, one
// Jupiter exact-in route from the user's account into the user's account with no platform fee, at most
// the asked amount in and at least the pool-based minimum out, and closing the wrapped SOL account back
// to the user. No instruction may need a signer other than the user.
export function assertStakeSwap(response: JupiterSwapInstructions, expected: StakeExpectation): ValidatedStakeSwap {
  if (response.tokenLedgerInstruction) throw new Error("swap uses a token ledger, which Latch never asks for");
  if ((response.otherInstructions ?? []).length > 0) throw new Error("swap contains instructions Latch did not ask for");
  const budget = (response.computeBudgetInstructions ?? []).map(toApiInstruction);
  const setup = (response.setupInstructions ?? []).map(toApiInstruction);
  const swapIx = toApiInstruction(response.swapInstruction);
  const cleanup = response.cleanupInstruction ? [toApiInstruction(response.cleanupInstruction)] : [];

  for (const ix of [...budget, ...setup, swapIx, ...cleanup]) {
    const stranger = ix.keys.find((key) => key.isSigner && key.pubkey !== expected.authority);
    if (stranger) throw new Error(`swap needs an unexpected signer: ${stranger.pubkey}`);
  }

  let computeUnitLimit: number | null = null;
  let microLamportsPerUnit: bigint | null = null;
  const otherBudget: Instruction[] = [];
  for (const ix of budget) {
    if (ix.programId !== COMPUTE_BUDGET_PROGRAM) throw new Error("swap's compute budget targets another program");
    const setting = readComputeBudget(ix.data);
    if (setting.limit !== undefined) computeUnitLimit = setting.limit;
    if (setting.price !== undefined) microLamportsPerUnit = setting.price;
    if (setting.keep) otherBudget.push(toKitInstruction(ix));
  }

  const createdAccounts: string[] = [];
  let wrapped = false;
  const kept: Instruction[] = [];
  for (const ix of setup) {
    if (ix.programId === ASSOCIATED_TOKEN_PROGRAM) {
      const account = assertAccountCreate(ix, expected);
      if (createdAccounts.includes(account)) throw new Error("swap creates the same token account twice");
      createdAccounts.push(account);
    } else if (ix.programId === SYSTEM_PROGRAM) {
      if (wrapped) throw new Error("swap wraps SOL twice");
      assertWrap(ix, expected);
      wrapped = true;
    } else if (!isSyncNative(ix, expected)) {
      throw new Error(`swap setup targets an unexpected program: ${ix.programId}`);
    }
    kept.push(toKitInstruction(ix));
  }

  if (swapIx.programId !== JUPITER_PROGRAM) throw new Error(`swap targets an unexpected program: ${swapIx.programId}`);
  const route = decodeRoute(swapIx.data);
  assertRouteAccounts(swapIx, route, expected);
  if (route.inAmount !== expected.amountIn) throw new Error("swap spends a different amount than asked");
  if (route.platformFeeBps !== 0) throw new Error("swap charges a platform fee");
  if (route.slippageBps > expected.maxSlippageBps) throw new Error("swap allows more slippage than asked");
  const guaranteedOut = routeMinimumOut(route);
  if (guaranteedOut < expected.minOut) throw new Error("swap would give back too little at its worst price");
  kept.push(toKitInstruction(swapIx));

  for (const ix of cleanup) {
    if (!isUnwrap(ix, expected)) throw new Error("swap cleanup does something other than unwrapping SOL to the user");
    kept.push(toKitInstruction(ix));
  }

  return { instructions: kept, guaranteedOut, computeUnitLimit, microLamportsPerUnit, otherBudget, createdAccounts };
}

function u32le(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

function u64le(value: bigint): number[] {
  return Array.from({ length: 8 }, (_, i) => Number((value >> BigInt(8 * i)) & 0xffn));
}

export function computeUnits(limit: number | null): number {
  return limit && limit > 0 ? Math.min(limit, MAX_COMPUTE_UNITS) : MAX_COMPUTE_UNITS;
}

// Jupiter's price per compute unit, lowered so the whole priority fee stays within the cap.
export function priorityPrice(limit: number | null, microLamportsPerUnit: bigint | null): bigint {
  if (!microLamportsPerUnit || microLamportsPerUnit <= 0n) return 0n;
  const cap = (MAX_PRIORITY_FEE_LAMPORTS * 1_000_000n) / BigInt(computeUnits(limit));
  return microLamportsPerUnit > cap ? cap : microLamportsPerUnit;
}

export function priorityFeeLamports(limit: number | null, microLamportsPerUnit: bigint | null): bigint {
  return divCeil(BigInt(computeUnits(limit)) * priorityPrice(limit, microLamportsPerUnit), 1_000_000n);
}

// The limit is always set explicitly, so the fee paid can never exceed what the simulation check allows.
export function stakeBudgetInstructions(limit: number | null, microLamportsPerUnit: bigint | null): Instruction[] {
  const program = address(COMPUTE_BUDGET_PROGRAM);
  const out: Instruction[] = [{ programAddress: program, data: Uint8Array.from([2, ...u32le(computeUnits(limit))]) }];
  const price = priorityPrice(limit, microLamportsPerUnit);
  if (price > 0n) out.push({ programAddress: program, data: Uint8Array.from([3, ...u64le(price)]) });
  return out;
}

export interface StakePlan extends StakeExpectation {
  instructions: Instruction[];
  lookupTables: Address[];
  guaranteedOut: bigint;
  createdAccounts: Address[];
  priorityFeeLamports: bigint;
  // Every account the transaction can write to other than the wallet and its two token accounts.
  writableAccounts: Address[];
}

export function planStakeSwap(response: JupiterSwapInstructions, expected: StakeExpectation): StakePlan {
  const swap = assertStakeSwap(response, expected);
  const lookupTables = (response.addressLookupTableAddresses ?? []).map((table) => address(table));
  const limit = swap.computeUnitLimit ?? response.computeUnitLimit ?? null;
  const instructions = [...stakeBudgetInstructions(limit, swap.microLamportsPerUnit), ...swap.otherBudget, ...swap.instructions];
  const own = [expected.authority, expected.wrappedSolAccount, expected.tokenAccount];
  const writable = new Set<Address>();
  for (const ix of instructions) {
    for (const meta of ix.accounts ?? []) {
      const isWritable = meta.role === AccountRole.WRITABLE || meta.role === AccountRole.WRITABLE_SIGNER;
      if (isWritable && !own.includes(meta.address)) writable.add(meta.address);
    }
  }
  return {
    ...expected,
    instructions,
    lookupTables,
    guaranteedOut: swap.guaranteedOut,
    createdAccounts: swap.createdAccounts.map((account) => address(account)),
    priorityFeeLamports: priorityFeeLamports(limit, swap.microLamportsPerUnit),
    writableAccounts: [...writable],
  };
}

export class StakeTooLarge extends Error {
  constructor(readonly bytes: number) {
    super(`stake transaction is ${bytes} of ${MAX_TRANSACTION_BYTES} bytes`);
  }
}

export async function compileStake(rpc: RpcClient, plan: StakePlan) {
  const [{ value: blockhash }, tables] = await Promise.all([
    rpc.getLatestBlockhash().send(),
    plan.lookupTables.length ? fetchAddressesForLookupTables(plan.lookupTables, rpc) : Promise.resolve({}),
  ]);
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(address(plan.authority), m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(plan.instructions, m),
  );
  const transaction = getBase64EncodedWireTransaction(compileTransaction(compressTransactionMessageUsingAddressLookupTables(message, tables)));
  const bytes = getBase64Encoder().encode(transaction).length;
  if (bytes > MAX_TRANSACTION_BYTES) throw new StakeTooLarge(bytes);
  return { transaction, lastValidBlockHeight: blockhash.lastValidBlockHeight };
}

// Token account layout: owner at 32..64, amount at 64, delegate option at 72..108, close authority
// option at 129..165.
const TOKEN_ACCOUNT_BYTES = 165;
const CONTROL_RANGES = [
  [32, 64],
  [72, 108],
  [129, 165],
] as const;

interface AccountState {
  lamports: bigint;
  owner: string;
  data: Uint8Array;
}

type RpcAccount = { lamports: bigint | number; owner?: string; data: unknown } | null | undefined;

// A simulation reports an account the transaction closed as an empty, zero-lamport account rather than
// null, so both read as "no account".
function readState(account: RpcAccount): AccountState | null {
  if (!account || BigInt(account.lamports) === 0n) return null;
  const encoded = Array.isArray(account.data) ? String(account.data[0]) : "";
  return { lamports: BigInt(account.lamports), owner: String(account.owner ?? ""), data: Uint8Array.from(getBase64Encoder().encode(encoded)) };
}

function tokenAmount(state: AccountState | null, authority: string): bigint {
  if (!state) return 0n;
  if (state.owner !== TOKEN_PROGRAM || state.data.length < TOKEN_ACCOUNT_BYTES) throw new StakeRejected("token account is not readable");
  const owner = Uint8Array.from(getAddressEncoder().encode(address(authority)));
  if (!owner.every((byte, i) => state.data[32 + i] === byte)) throw new StakeRejected("token account is not the user's");
  return new DataView(state.data.buffer, state.data.byteOffset).getBigUint64(64, true);
}

function sameControl(was: AccountState, now: AccountState): boolean {
  return CONTROL_RANGES.every(([from, to]) => {
    for (let i = from; i < to; i += 1) if (was.data[i] !== now.data[i]) return false;
    return true;
  });
}

// The whole transaction is simulated against state no older than the balances it is compared with.
// The user's SOL is counted as the wallet plus the wrapped SOL account, so wrapping and unwrapping
// cancel out. Staking may cost the wallet at most the SOL staked plus the fee, the capped priority fee
// and the rent of a token account it was checked to create, and must leave at least the guaranteed
// tokens in the user's account. Unstaking may spend at most the tokens asked for and must bring back at
// least the guaranteed SOL less those same costs. Neither may close the staked token account or change who
// controls either token account.
export async function assertStakeSimulation(rpc: RpcClient, transaction: string, plan: StakePlan): Promise<void> {
  const watched = [plan.authority, plan.wrappedSolAccount, plan.tokenAccount].map((account) => address(account));
  const before = await rpc.getMultipleAccounts(watched, { encoding: "base64", commitment: "confirmed" }).send();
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
    console.error("stake simulation failed", value.err, value.logs?.slice(-10));
    throw new StakeRejected("stake transaction failed in simulation");
  }
  const [walletBefore, wsolBefore, heldTokenBefore] = before.value.map((account) => readState(account as RpcAccount));
  const [walletAfter, wsolAfter, heldTokenAfter] = (value.accounts ?? []).map((account) => readState(account as RpcAccount));
  if (!walletBefore || !walletAfter) throw new StakeRejected("simulation did not report the wallet");
  if (heldTokenBefore && !heldTokenAfter) throw new StakeRejected("swap closes the user's staked token account");
  for (const [was, now] of [
    [wsolBefore, wsolAfter],
    [heldTokenBefore, heldTokenAfter],
  ] as const) {
    if (was && now && !sameControl(was, now)) throw new StakeRejected("swap changes who controls the user's token account");
  }

  const solBefore = walletBefore.lamports + (wsolBefore?.lamports ?? 0n);
  const solAfter = walletAfter.lamports + (wsolAfter?.lamports ?? 0n);
  const heldBefore = tokenAmount(heldTokenBefore, plan.authority);
  const heldAfter = tokenAmount(heldTokenAfter, plan.authority);
  // Rent kept in a new staked token account. A new wrapped SOL account's rent is still counted as the user's SOL.
  const tokenCreated = plan.createdAccounts.includes(address(plan.tokenAccount)) && !heldTokenBefore && heldTokenAfter;
  const rentKept = tokenCreated ? (heldTokenAfter.lamports < TOKEN_ACCOUNT_RENT_LAMPORTS ? heldTokenAfter.lamports : TOKEN_ACCOUNT_RENT_LAMPORTS) : 0n;
  const maxCost = SIGNATURE_FEE_LAMPORTS + plan.priorityFeeLamports + rentKept;

  if (plan.direction === "stake") {
    if (solAfter < solBefore - plan.amountIn - maxCost) throw new StakeRejected("swap would take more SOL than staked");
    if (heldAfter < heldBefore + plan.guaranteedOut) throw new StakeRejected("swap would give back less of the token than promised");
  } else {
    if (heldAfter < heldBefore - plan.amountIn) throw new StakeRejected("swap would take more of the token than asked");
    if (solAfter < solBefore + plan.guaranteedOut - maxCost) throw new StakeRejected("swap would give back less SOL than promised");
  }
}
