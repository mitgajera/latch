import {
  PhoenixAuthError,
  PhoenixHttpError,
  SwapDirection,
  buildSwapNativeIx,
  encodeSwapNative,
  getPhoenixGlobalVaultAddress,
  getPhoenixTraderSubaccountAddress,
  packVenueInstructions,
  resolvePhoenixBuilderAddresses,
  type ActiveTraderBufferAddressArray,
  type Authority,
  type GlobalTraderIndexAddressArray,
  type MintAddress,
  type PerpAssetMapAddress,
  type TokenAccountAddress,
  type TraderAddress,
  type WithdrawQueueAddress,
} from "@ellipsis-labs/rise";
import {
  AccountRole,
  address,
  generateKeyPairSigner,
  getAddressEncoder,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
  type Address,
  type Instruction,
} from "@solana/kit";
import { ASSOCIATED_TOKEN_PROGRAM_ADDRESS, findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { LatchPhoenixContext } from "./client";
import type { ApiInstruction } from "./onboarding";
import {
  MAX_COMPUTE_UNITS,
  MAX_MICRO_LAMPORTS_PER_UNIT,
  SETTLE_BUFFER_BPS,
  SettlementLoginRequired,
  SettlementNeedsSol,
  SIGNATURE_FEE_LAMPORTS,
  TOKEN_ACCOUNT_RENT_LAMPORTS,
  SettlementRejected,
  SettlementTooLarge,
  WITHDRAW_COMPUTE_UNITS,
  assertNoOtherUserTokenAccounts,
  assertSettlementSimulation,
  assertWalletCoversSettlement,
  assertSettlementSwap,
  compileSettlement,
  computeBudgetInstructions,
  decodeSwapNative,
  maxPriorityFeeLamports,
  planSettlement,
  settlementLamports,
  type RpcClient,
  type SettlementExpectation,
  type SettlementPlan,
} from "./settlement";
import type { LiveAccount } from "./unlatch";

const COMPUTE_BUDGET = "ComputeBudget111111111111111111111111111111";
const ATA_PROGRAM: string = ASSOCIATED_TOKEN_PROGRAM_ADDRESS;
const TOKEN_PROGRAM: string = TOKEN_PROGRAM_ADDRESS;
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const SYSTEM = "11111111111111111111111111111111";
const WSOL_MINT = "So11111111111111111111111111111111111111112";

const DEBT = 400_000n; // $0.40 of fees left after the unlatch
const PRICE = 200_000_000n; // $200 a SOL
const SLIPPAGE = 50n;
const NATIVE_SOL = 30_000_000n; // 0.03 SOL held back as the reserve

const fresh = async () => (await generateKeyPairSigner()).address;

interface World {
  wallet: Authority;
  stranger: Address;
  trader: TraderAddress;
  mint: MintAddress;
  perpAssetMap: string;
  withdrawQueue: string;
  globalVault: string;
  globalTraderIndex: string[];
  activeTraderBuffer: string[];
  quoteAccount: Address;
  wrappedSol: Address;
  venueProgram: Address;
  pool: Address;
  program: Address;
  globalConfig: Address;
}

let w: World;

beforeAll(async () => {
  const addresses = resolvePhoenixBuilderAddresses();
  const wallet = (await fresh()) as Authority;
  const mint = (await fresh()) as MintAddress;
  w = {
    wallet,
    stranger: await fresh(),
    trader: await getPhoenixTraderSubaccountAddress({
      authority: wallet,
      traderPdaIndex: 0,
      subaccountIndex: 0,
      phoenixProgramAddress: addresses.phoenixProgramAddress,
    }),
    mint,
    perpAssetMap: await fresh(),
    withdrawQueue: await fresh(),
    globalVault: await getPhoenixGlobalVaultAddress(mint, addresses.phoenixProgramAddress),
    globalTraderIndex: [await fresh()],
    activeTraderBuffer: [await fresh(), await fresh()],
    quoteAccount: (await findAssociatedTokenPda({ owner: wallet, mint, tokenProgram: address(TOKEN_PROGRAM) }))[0],
    wrappedSol: (
      await findAssociatedTokenPda({ owner: wallet, mint: address(WSOL_MINT), tokenProgram: address(TOKEN_PROGRAM) })
    )[0],
    venueProgram: await fresh(),
    pool: await fresh(),
    program: addresses.phoenixProgramAddress,
    globalConfig: addresses.globalConfigurationAddress,
  };
});

function toApi(ix: Instruction): ApiInstruction {
  return {
    programId: ix.programAddress,
    data: Array.from(ix.data ?? []),
    keys: (ix.accounts ?? []).map((meta) => ({
      pubkey: meta.address,
      isSigner: meta.role === AccountRole.WRITABLE_SIGNER || meta.role === AccountRole.READONLY_SIGNER,
      isWritable: meta.role === AccountRole.WRITABLE_SIGNER || meta.role === AccountRole.WRITABLE,
    })),
  };
}

// A venue that takes the SOL Phoenix hands the wallet and pays USDC into the wallet's token account.
function venueInstructions(extra: Instruction[] = []): Instruction[] {
  return [
    {
      programAddress: w.venueProgram,
      accounts: [
        { address: w.wallet, role: AccountRole.WRITABLE_SIGNER },
        { address: w.pool, role: AccountRole.WRITABLE },
        { address: w.quoteAccount, role: AccountRole.WRITABLE },
        { address: address(TOKEN_PROGRAM), role: AccountRole.READONLY },
      ],
      data: Uint8Array.from([9, 9, 9]),
    },
    ...extra,
  ];
}

interface SwapOptions {
  direction?: SwapDirection;
  amountIn?: bigint;
  minAmountOut?: bigint;
  venue?: Instruction[];
  signer?: string;
  trader?: TraderAddress;
}

async function swapIx(options: SwapOptions = {}): Promise<ApiInstruction> {
  const signer = (options.signer ?? w.wallet) as Authority;
  const ix = await buildSwapNativeIx({
    signer,
    traderAccount: options.trader ?? w.trader,
    mint: w.mint,
    perpAssetMap: w.perpAssetMap as PerpAssetMapAddress,
    signerQuoteTokenAccount: w.quoteAccount as TokenAccountAddress,
    withdrawQueue: w.withdrawQueue as WithdrawQueueAddress,
    globalTraderIndex: w.globalTraderIndex as GlobalTraderIndexAddressArray,
    activeTraderBuffer: w.activeTraderBuffer as ActiveTraderBufferAddressArray,
    direction: options.direction ?? SwapDirection.Sell,
    amountIn: options.amountIn ?? 2_000_000n,
    minAmountOut: options.minAmountOut ?? 401_000n,
    venue: packVenueInstructions(signer, options.venue ?? venueInstructions()),
  });
  return toApi(ix as Instruction);
}

function ataCreate(owner: string = w.wallet): ApiInstruction {
  return {
    programId: ATA_PROGRAM,
    data: [1],
    keys: [
      { pubkey: w.wallet, isSigner: true, isWritable: true },
      { pubkey: w.quoteAccount, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: w.mint, isSigner: false, isWritable: false },
      { pubkey: SYSTEM, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false },
    ],
  };
}

const budget = (data: number[]): ApiInstruction => ({ programId: COMPUTE_BUDGET, data, keys: [] });
const limitIx = (units: number) => budget([2, units & 0xff, (units >> 8) & 0xff, (units >> 16) & 0xff, units >>> 24]);
const priceIx = (price: number) => budget([3, price & 0xff, (price >> 8) & 0xff, (price >> 16) & 0xff, 0, 0, 0, 0, 0]);

function expectation(overrides: Partial<SettlementExpectation> = {}): SettlementExpectation {
  return {
    authority: w.wallet,
    phoenixProgram: w.program,
    traderAccount: w.trader,
    globalConfig: w.globalConfig,
    perpAssetMap: w.perpAssetMap,
    globalVault: w.globalVault,
    withdrawQueue: w.withdrawQueue,
    quoteAccount: w.quoteAccount,
    wrappedSolAccount: w.wrappedSol,
    quoteMint: w.mint,
    arenas: [...w.globalTraderIndex, ...w.activeTraderBuffer],
    maxLamportsIn: 2_000_000n,
    debtMicroUsd: DEBT,
    ...overrides,
  };
}

describe("settlementLamports", () => {
  it("sells enough SOL at the worst accepted price to cover the debt plus the buffer", () => {
    const lamports = settlementLamports(DEBT, PRICE, SLIPPAGE);
    // $0.40 * 1.005 at $199 a SOL is 0.00202010... SOL, rounded up.
    expect(lamports).toBe(2_020_101n);
    const worst = (PRICE * (10_000n - SLIPPAGE)) / 10_000n;
    expect((lamports * worst) / 1_000_000_000n).toBeGreaterThanOrEqual((DEBT * (10_000n + SETTLE_BUFFER_BPS)) / 10_000n);
  });

  it("refuses no debt, a zero price or slippage that wipes out the price", () => {
    expect(() => settlementLamports(0n, PRICE, SLIPPAGE)).toThrow(/no debt/);
    expect(() => settlementLamports(DEBT, 0n, SLIPPAGE)).toThrow(/price/);
    expect(() => settlementLamports(DEBT, PRICE, 10_000n)).toThrow(/slippage/);
  });
});

describe("decodeSwapNative", () => {
  it("reads back what the Rise SDK encodes", () => {
    const venue = packVenueInstructions(w.wallet, venueInstructions());
    const data = encodeSwapNative(SwapDirection.Sell, 123n, 456n, venue.instructions);
    const decoded = decodeSwapNative(data);
    expect(decoded).toMatchObject({ direction: SwapDirection.Sell, amountIn: 123n, minAmountOut: 456n });
    expect(decoded.venue).toHaveLength(1);
    expect(decoded.venue[0].accounts[0]).toEqual({ index: 1, isSigner: true, isWritable: true });
    expect(Array.from(decoded.venue[0].data)).toEqual([9, 9, 9]);
  });

  it("refuses truncated data, trailing bytes and other instructions", () => {
    const data = Array.from(encodeSwapNative(SwapDirection.Sell, 1n, 1n, []));
    expect(() => decodeSwapNative(data.slice(0, -1))).toThrow(/truncated/);
    expect(() => decodeSwapNative([...data, 0])).toThrow(/trailing/);
    expect(() => decodeSwapNative([0, ...data.slice(1)])).toThrow(/not a swap/);
  });
});

describe("assertSettlementSwap", () => {
  it("accepts compute budget, the user's token account and one swap, keeping only the last two", async () => {
    const result = assertSettlementSwap([limitIx(300_000), priceIx(5_000), ataCreate(), await swapIx()], expectation());
    expect(result.instructions).toHaveLength(2);
    expect(result.instructions[0].programAddress).toBe(ATA_PROGRAM);
    expect(result).toMatchObject({ amountIn: 2_000_000n, minQuoteOut: 401_000n, computeUnitLimit: 300_000, microLamportsPerUnit: 5_000n });
    expect(result.createdAccounts).toEqual([w.quoteAccount]);
  });

  it("rejects any other program, such as a System transfer to someone else", async () => {
    const transfer: ApiInstruction = {
      programId: SYSTEM,
      data: [2, 0, 0, 0, 0, 202, 154, 59, 0, 0, 0, 0],
      keys: [
        { pubkey: w.wallet, isSigner: true, isWritable: true },
        { pubkey: w.stranger, isSigner: false, isWritable: true },
      ],
    };
    expect(() => assertSettlementSwap([transfer], expectation())).toThrow(/unexpected program/);
    expect(() => assertSettlementSwap([budget([5, 0, 0, 0, 0])], expectation())).toThrow(/compute budget/);
  });

  it("keeps a heap frame up to 256 KiB and a loaded-data limit as Phoenix sent them", async () => {
    const result = assertSettlementSwap([budget([1, 0, 0, 4, 0]), budget([4, 0, 0, 0, 4]), await swapIx()], expectation());
    expect(result.instructions).toHaveLength(1);
    expect(result.otherBudget.map((ix) => Array.from(ix.data ?? []))).toEqual([[1, 0, 0, 4, 0], [4, 0, 0, 0, 4]]);
    expect(result.computeUnitLimit).toBeNull();
    const swap = await swapIx();
    expect(() => assertSettlementSwap([budget([1, 0, 4, 4, 0]), swap], expectation())).toThrow(/compute budget/);
  });

  it("rejects a signer other than the user, anywhere", async () => {
    const swap = await swapIx();
    swap.keys.push({ pubkey: w.stranger, isSigner: true, isWritable: false });
    expect(() => assertSettlementSwap([swap], expectation())).toThrow(/unexpected signer/);
  });

  it("rejects a swap for another trader account or signed by someone else", async () => {
    const other = await swapIx({ trader: (await fresh()) as TraderAddress });
    expect(() => assertSettlementSwap([other], expectation())).toThrow(/trader account/);
    const theirs = await swapIx({ signer: w.stranger, venue: [] });
    expect(() => assertSettlementSwap([theirs], expectation())).toThrow(/unexpected signer/);
  });

  it("rejects a swap that sells more SOL than asked for, buys instead, or does not clear the debt", async () => {
    const tooMuch = await swapIx({ amountIn: 2_000_001n });
    const buy = await swapIx({ direction: SwapDirection.Buy });
    const short = await swapIx({ minAmountOut: DEBT - 1n });
    expect(() => assertSettlementSwap([tooMuch], expectation())).toThrow(/more SOL/);
    expect(() => assertSettlementSwap([buy], expectation())).toThrow(/does not sell/);
    expect(() => assertSettlementSwap([short], expectation())).toThrow(/not clear the debt/);
  });

  it("rejects a venue instruction that needs anyone but the user to sign", async () => {
    const swap = await swapIx();
    const data = decodeSwapNative(swap.data);
    const venueStart = 12 + 3;
    // Flip the signer bit on the pool account (packed index 2) inside the instruction bytes.
    const metaOffset = swap.data.length - data.venue[0].accounts.length + 1;
    swap.data[metaOffset] |= 0b10;
    expect(swap.keys[venueStart + 2].pubkey).toBe(w.pool);
    expect(() => assertSettlementSwap([swap], expectation())).toThrow(/unexpected signer/);
  });

  it("rejects a venue that calls back into Phoenix", async () => {
    const reentry: Instruction = { programAddress: w.program, accounts: [], data: Uint8Array.from([1]) };
    const swap = await swapIx({ venue: venueInstructions([reentry]) });
    expect(() => assertSettlementSwap([swap], expectation())).toThrow(/back into Phoenix/);
  });

  it("rejects two swaps, no swap, or a token account for someone else", async () => {
    const swap = await swapIx();
    expect(() => assertSettlementSwap([swap, swap], expectation())).toThrow(/more than one swap/);
    expect(() => assertSettlementSwap([ataCreate()], expectation())).toThrow(/no swap/);
    expect(() => assertSettlementSwap([ataCreate(w.stranger), swap], expectation())).toThrow(/not the user's/);
  });

  it("rejects a swap against other exchange accounts", async () => {
    const swap = await swapIx();
    expect(() => assertSettlementSwap([swap], expectation({ withdrawQueue: w.stranger }))).toThrow(/withdraw queue/);
    expect(() => assertSettlementSwap([swap], expectation({ arenas: [w.stranger] }))).toThrow(/trader index/);
  });
});

describe("settlement venue instructions", () => {
  const ix = (programAddress: string, accounts: [string, AccountRole][], data: number[]): Instruction => ({
    programAddress: address(programAddress),
    accounts: accounts.map(([account, role]) => ({ address: address(account), role })),
    data: Uint8Array.from(data),
  });
  const S = AccountRole.WRITABLE_SIGNER;
  const W = AccountRole.WRITABLE;
  const transferTo = (to: string) => ix(SYSTEM, [[w.wallet, S], [to, W]], [2, 0, 0, 0, 64, 66, 15, 0, 0, 0, 0, 0]);
  const check = async (extra: Instruction[]) =>
    assertSettlementSwap([await swapIx({ venue: venueInstructions(extra) })], expectation());

  it("accepts wrapping SOL into the user's own wrapped SOL account and unwrapping it back", async () => {
    const sync = ix(TOKEN_PROGRAM, [[w.wrappedSol, W]], [17]);
    const close = ix(TOKEN_PROGRAM, [[w.wrappedSol, W], [w.wallet, W], [w.wallet, S]], [9]);
    await expect(check([transferTo(w.wrappedSol), sync, close])).resolves.toMatchObject({ amountIn: 2_000_000n });
  });

  it("rejects a SOL transfer anywhere else", async () => {
    await expect(check([transferTo(w.stranger)])).rejects.toThrow(/moves SOL/);
  });

  it("rejects token transfers, approvals and authority changes signed by the user", async () => {
    for (const tag of [3, 4, 6, 12, 13]) {
      const token = ix(TOKEN_PROGRAM, [[w.quoteAccount, W], [w.stranger, W], [w.wallet, S]], [tag, 1, 0, 0, 0, 0, 0, 0, 0]);
      await expect(check([token])).rejects.toThrow(/unexpected token instruction/);
    }
  });

  it("rejects closing a token account to anyone but the user", async () => {
    const close = ix(TOKEN_PROGRAM, [[w.wrappedSol, W], [w.stranger, W], [w.wallet, S]], [9]);
    await expect(check([close])).rejects.toThrow(/unexpected token instruction/);
  });

  it("rejects a token account created for someone else", async () => {
    const create = ix(ATA_PROGRAM, [[w.wallet, S], [w.pool, W], [w.stranger, W], [w.mint, W], [SYSTEM, W], [TOKEN_PROGRAM, W]], [1]);
    await expect(check([create])).rejects.toThrow(/not the user's/);
  });
});

describe("settlement swap accounts", () => {
  it("rejects each fixed account Phoenix might swap out", async () => {
    const cases: [number, RegExp][] = [
      [0, /program/],
      [2, /global configuration/],
      [3, /asset map/],
      [4, /vault/],
      [9, /quote token account/],
      [11, /withdraw queue/],
    ];
    for (const [index, message] of cases) {
      const swap = await swapIx();
      swap.keys[index] = { ...swap.keys[index], pubkey: w.stranger };
      expect(() => assertSettlementSwap([swap], expectation())).toThrow(message);
    }
    const swap = await swapIx();
    swap.keys[8] = { pubkey: w.stranger, isSigner: false, isWritable: true };
    expect(() => assertSettlementSwap([swap], expectation())).toThrow(/signer/);
  });
});

describe("computeBudgetInstructions", () => {
  it("adds room for the withdraw and caps the limit and price", () => {
    const [limit, price] = computeBudgetInstructions(200_000, 5n);
    expect(new DataView(limit.data!.buffer).getUint32(1, true)).toBe(200_000 + WITHDRAW_COMPUTE_UNITS);
    expect(new DataView(price.data!.buffer).getBigUint64(1, true)).toBe(5n);
    const [maxLimit, maxPrice] = computeBudgetInstructions(MAX_COMPUTE_UNITS, MAX_MICRO_LAMPORTS_PER_UNIT * 10n);
    expect(new DataView(maxLimit.data!.buffer).getUint32(1, true)).toBe(MAX_COMPUTE_UNITS);
    expect(new DataView(maxPrice.data!.buffer).getBigUint64(1, true)).toBe(MAX_MICRO_LAMPORTS_PER_UNIT);
    expect(computeBudgetInstructions(null, null)).toEqual([]);
  });

  it("sets the limit it charges for when there is a price but no estimate", () => {
    for (const units of [null, 0]) {
      const [limit, price] = computeBudgetInstructions(units, 1_000n);
      expect(new DataView(limit.data!.buffer).getUint32(1, true)).toBe(MAX_COMPUTE_UNITS);
      expect(new DataView(price.data!.buffer).getBigUint64(1, true)).toBe(1_000n);
      expect(maxPriorityFeeLamports(units, 1_000n)).toBe(BigInt(MAX_COMPUTE_UNITS) / 1_000n);
    }
  });
});

describe("planSettlement", () => {
  const live = (): LiveAccount => ({
    traderAccount: w.trader,
    nativeSolLamports: NATIVE_SOL,
    quoteBalanceMicroUsd: -DEBT,
    debtMicroUsd: DEBT,
    position: { baseLots: 0n, entryPriceQuoteLotsPerBaseLot: 0n, unsettledFundingMicroUsd: 0n },
  });

  function fakeContext(answer: (request: { amountAtoms?: number }) => Promise<unknown>) {
    const requests: Record<string, unknown>[] = [];
    const ctx = {
      instructions: { addresses: resolvePhoenixBuilderAddresses() },
      phoenix: {
        exchange: {
          ready: async () => ({
            exchange: {
              perpAssetMap: w.perpAssetMap,
              globalVault: w.globalVault,
              withdrawQueue: w.withdrawQueue,
              canonicalMint: w.mint,
              globalTraderIndex: w.globalTraderIndex,
              activeTraderBuffer: w.activeTraderBuffer,
            },
          }),
        },
        api: {
          collateral: () => ({
            buildSwapTransaction: async (request: Record<string, unknown>) => {
              requests.push(request);
              return answer(request);
            },
          }),
        },
      },
    } as unknown as LatchPhoenixContext;
    return { ctx, requests };
  }

  const response = async (request: { amountAtoms?: number }) => ({
    transaction: "AA==",
    transactionVersion: 0,
    instructions: [limitIx(250_000), ataCreate(), await swapIx({ amountIn: BigInt(request.amountAtoms!) })],
    addressLookupTableAddresses: [w.pool],
    venue: "test",
    amountInAtoms: request.amountAtoms,
    swapNativeAmountInAtoms: request.amountAtoms,
    expectedAmountOutAtoms: 403_000,
    minAmountOutAtoms: 401_000,
    priceImpactBps: 3,
    contextSlot: 1,
    computeUnitLimit: 250_000,
    blockhash: SYSTEM,
    lastValidBlockHeight: 1,
  });

  it("logs Phoenix's whole answer when it refuses it, and still refuses", async () => {
    const stranger = { programId: w.venueProgram, keys: [{ pubkey: w.wallet, isSigner: true, isWritable: true }], data: [1, 2, 255] };
    const { ctx } = fakeContext(async (request) => ({ ...(await response(request)), instructions: [stranger] }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expect(planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE)).rejects.toBeInstanceOf(SettlementRejected);
      const logged = JSON.parse(String(warn.mock.calls[0][1]));
      expect(logged.instructions).toEqual([{ program: w.venueProgram, accounts: [`${w.wallet} signer writable`], data: "0102ff" }]);
      expect(logged.expected.canonicalMint).toBe(w.mint);
    } finally {
      warn.mockRestore();
    }
  });

  it("sends the user's Phoenix sign-in only as the bearer token of its own swap request", async () => {
    const { ctx, requests } = fakeContext(response);
    (ctx as { apiUrl: string }).apiUrl = "https://perp-api.phoenix.trade";
    const seen: { url: string; authorization: string | null }[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push({ url: String(input), authorization: new Headers(init?.headers).get("authorization") });
      return new Response('{"error":"boom"}', { status: 500, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    try {
      await expect(planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE, "token-123")).rejects.toBeInstanceOf(SettlementRejected);
    } finally {
      globalThis.fetch = realFetch;
    }
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((r) => r.url.startsWith("https://perp-api.phoenix.trade/v1/ix/swap") && r.authorization === "Bearer token-123")).toBe(true);
    // The shared, signed-out client is not used for a signed-in request.
    expect(requests).toEqual([]);
  });

  it("asks for an exact-in SOL sale sized from the debt, paid by the user, and withdraws the rest", async () => {
    const { ctx, requests } = fakeContext(response);
    const plan = await planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE);
    const lamports = settlementLamports(DEBT, PRICE, SLIPPAGE);
    expect(requests).toEqual([
      {
        authority: w.wallet,
        assetIn: "sol",
        assetOut: "quote",
        amountAtoms: Number(lamports),
        slippageBps: Number(SLIPPAGE),
        traderSubaccountIndex: 0,
        feePayer: w.wallet,
        transactionVersion: 0,
      },
    ]);
    expect(plan.lamportsIn).toBe(lamports);
    expect(plan.withdrawLamports).toBe(NATIVE_SOL - lamports);
    expect(plan.lookupTables).toEqual([w.pool]);
    expect(plan.tokenAccounts).toEqual([w.quoteAccount, w.wrappedSol]);
    // Everything else the transaction writes, for the token account checks: never the wallet or the two ATAs.
    expect(plan.writableAccounts).toContain(w.pool);
    expect(plan.writableAccounts).toContain(w.trader);
    expect(plan.writableAccounts).not.toContain(w.wallet);
    expect(plan.writableAccounts).not.toContain(w.quoteAccount);
    expect(plan.writableAccounts).not.toContain(w.wrappedSol);
    // Compute limit, compute price is absent, token account, swap, then the withdraw.
    expect(plan.instructions.map((ix) => ix.programAddress)).toEqual([COMPUTE_BUDGET, ATA_PROGRAM, w.program, w.program]);
    expect(new DataView(plan.instructions[0].data!.buffer).getUint32(1, true)).toBe(250_000 + WITHDRAW_COMPUTE_UNITS);
    const withdraw = plan.instructions[3];
    expect(withdraw.accounts?.[3].address).toBe(w.wallet);
    expect(new DataView(withdraw.data!.buffer, withdraw.data!.byteOffset).getBigUint64(9, true)).toBe(NATIVE_SOL - lamports);
  });

  it("reports a login requirement when Phoenix answers 401 or 403", async () => {
    for (const status of [401, 403]) {
      const { ctx } = fakeContext(async () => {
        throw new PhoenixHttpError(status, `HTTP ${status}`);
      });
      await expect(planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE)).rejects.toBeInstanceOf(SettlementLoginRequired);
    }
    const { ctx } = fakeContext(async () => {
      throw new PhoenixAuthError("Authenticated request requires a valid auth session", "no_auth_session");
    });
    await expect(planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE)).rejects.toBeInstanceOf(SettlementLoginRequired);
  });

  it("does not mistake an auth timeout or rate limit for a missing sign-in", async () => {
    for (const code of ["timeout", "network_error", "rate_limited"]) {
      const { ctx } = fakeContext(async () => {
        throw new PhoenixAuthError("auth trouble", code);
      });
      await expect(planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE)).rejects.toBeInstanceOf(PhoenixAuthError);
    }
  });

  it("turns other Phoenix answers into a refused settlement and passes anything else through", async () => {
    for (const status of [429, 500]) {
      const { ctx } = fakeContext(async () => {
        throw new PhoenixHttpError(status, `HTTP ${status}`);
      });
      await expect(planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE)).rejects.toThrow(new RegExp(`HTTP ${status}`));
      await expect(planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE)).rejects.toBeInstanceOf(SettlementRejected);
    }
    const { ctx } = fakeContext(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE)).rejects.toBeInstanceOf(TypeError);
  });

  it("refuses without asking Phoenix when the SOL left cannot cover the debt", async () => {
    const { ctx, requests } = fakeContext(response);
    await expect(planSettlement(ctx, w.wallet, { ...live(), nativeSolLamports: 1_000n }, PRICE, SLIPPAGE)).rejects.toThrow(
      RangeError,
    );
    expect(requests).toEqual([]);
  });

  it("refuses a swap Phoenix sized larger than asked", async () => {
    const { ctx } = fakeContext(async (request) => ({
      ...(await response(request)),
      instructions: [await swapIx({ amountIn: BigInt(request.amountAtoms!) + 1n })],
    }));
    await expect(planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE)).rejects.toThrow(/more SOL/);
    await expect(planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE)).rejects.toBeInstanceOf(SettlementRejected);
  });

  it("refuses a lookup table that is not an address", async () => {
    const { ctx } = fakeContext(async (request) => ({ ...(await response(request)), addressLookupTableAddresses: ["not-an-address"] }));
    await expect(planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE)).rejects.toBeInstanceOf(SettlementRejected);
  });
});

describe("compileSettlement", () => {
  const BLOCKHASH = "EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N";

  function fakeRpc(tables: Record<string, string[]> = {}) {
    return {
      getLatestBlockhash: () => ({ send: async () => ({ value: { blockhash: BLOCKHASH, lastValidBlockHeight: 99n } }) }),
      getMultipleAccounts: (addresses: string[]) => ({
        send: async () => ({
          context: { slot: 1n },
          value: addresses.map((table) => ({
            data: {
              parsed: {
                info: {
                  addresses: tables[table],
                  authority: w.wallet,
                  deactivationSlot: "18446744073709551615",
                  lastExtendedSlot: "1",
                  lastExtendedSlotStartIndex: 0,
                },
                type: "lookupTable",
              },
              program: "address-lookup-table",
              space: 56n + 32n * BigInt(tables[table].length),
            },
            executable: false,
            lamports: 1_000_000n,
            owner: "AddressLookupTab1e1111111111111111111111111",
            space: 56n + 32n * BigInt(tables[table].length),
          })),
        }),
      }),
    } as unknown as RpcClient;
  }

  async function bigPlan(accounts: number, lookupTables: Address[] = []): Promise<{ plan: SettlementPlan; keys: Address[] }> {
    const keys = await Promise.all(Array.from({ length: accounts }, fresh));
    const ix: Instruction = {
      programAddress: w.program,
      accounts: [{ address: w.wallet, role: AccountRole.WRITABLE_SIGNER }, ...keys.map((key) => ({ address: key, role: AccountRole.WRITABLE }))],
      data: new Uint8Array(40),
    };
    return { plan: { instructions: [ix], lookupTables, lamportsIn: 1n, minQuoteOut: 1n, withdrawLamports: 1n, tokenAccounts: [], writableAccounts: [], createdAccounts: [], priorityFeeLamports: 0n, venue: "test" }, keys };
  }

  it("compiles a small settlement for the user's wallet as fee payer", async () => {
    const { plan } = await bigPlan(3);
    const built = await compileSettlement(fakeRpc(), w.wallet, plan);
    expect(built.lastValidBlockHeight).toBe(99n);
    const tx = getTransactionDecoder().decode(getBase64Encoder().encode(built.transaction));
    const message = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
    expect(message.staticAccounts[0]).toBe(w.wallet);
  });

  it("refuses a settlement too large for one transaction", async () => {
    const { plan } = await bigPlan(40);
    await expect(compileSettlement(fakeRpc(), w.wallet, plan)).rejects.toBeInstanceOf(SettlementTooLarge);
  });

  it("fits the same settlement once Phoenix's lookup table holds its accounts", async () => {
    const table = await fresh();
    const { plan, keys } = await bigPlan(40, [table]);
    const built = await compileSettlement(fakeRpc({ [table]: keys }), w.wallet, plan);
    const tx = getTransactionDecoder().decode(getBase64Encoder().encode(built.transaction));
    const message = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
    expect("addressTableLookups" in message && message.addressTableLookups?.[0]?.lookupTableAddress).toBe(table);
    expect(tx.messageBytes.length).toBeLessThan(1232);
  });
});

describe("assertSettlementSimulation", () => {
  const BEFORE = 5_000_000n;
  const WITHDRAW = 20_000_000n;
  const RENT = 2_039_280n;

  function tokenAccount(amount: bigint, delegate?: string, owner: string = w.wallet): string {
    const data = new Uint8Array(165);
    data.set(getAddressEncoder().encode(address(owner)), 32);
    new DataView(data.buffer).setBigUint64(64, amount, true);
    if (delegate) {
      data[72] = 1;
      data.set(getAddressEncoder().encode(address(delegate)), 76);
    }
    return Buffer.from(data).toString("base64");
  }

  type Raw = { lamports: bigint; owner: string; data: [string, "base64"] } | null;
  const wallet = (lamports: bigint): Raw => ({ lamports, owner: SYSTEM, data: ["", "base64"] });
  // A wrapped SOL account holds its tokens as lamports on top of rent.
  const token = (amount: bigint, delegate?: string, owner?: string, lamports = RENT): Raw => ({
    lamports,
    owner: TOKEN_PROGRAM,
    data: [tokenAccount(amount, delegate, owner), "base64"],
  });

  function fakeRpc(pre: Raw[], post: Raw[] | null, err: unknown = null) {
    const calls: unknown[] = [];
    const rpc = {
      getMultipleAccounts: () => ({ send: async () => ({ context: { slot: 42n }, value: pre }) }),
      simulateTransaction: (tx: string, config: unknown) => {
        calls.push(config);
        return { send: async () => ({ value: { err, logs: [], accounts: post } }) };
      },
    } as unknown as RpcClient;
    return { rpc, calls };
  }

  const noCosts = { createdAccounts: [], priorityFeeLamports: 0n };
  const run = (rpc: RpcClient, costs: Parameters<typeof assertSettlementSimulation>[6] = noCosts) =>
    assertSettlementSimulation(rpc, w.wallet, "AA==", WITHDRAW, [w.quoteAccount, w.wrappedSol], [], costs);

  it("passes when the wallet gets its SOL back less the fees and the token accounts are untouched", async () => {
    const { rpc, calls } = fakeRpc(
      [wallet(BEFORE), token(7n), null],
      [wallet(BEFORE + WITHDRAW - SIGNATURE_FEE_LAMPORTS - 1_000_000n), token(7n), null],
    );
    await expect(run(rpc, { createdAccounts: [], priorityFeeLamports: 1_000_000n })).resolves.toBeUndefined();
    expect(calls[0]).toMatchObject({
      sigVerify: false,
      replaceRecentBlockhash: true,
      minContextSlot: 42n,
      accounts: { addresses: [w.wallet, w.quoteAccount, w.wrappedSol] },
    });
  });

  it("rejects a transaction that fails in simulation", async () => {
    const { rpc } = fakeRpc([wallet(BEFORE), null, null], [wallet(BEFORE), null, null], { InstructionError: [1, { Custom: 0x2002 }] });
    await expect(run(rpc)).rejects.toBeInstanceOf(SettlementRejected);
  });

  it("rejects a transaction that would take even one lamport more than its known costs", async () => {
    const { rpc: exact } = fakeRpc([wallet(BEFORE), null, null], [wallet(BEFORE + WITHDRAW - SIGNATURE_FEE_LAMPORTS), null, null]);
    await expect(run(exact)).resolves.toBeUndefined();
    const { rpc } = fakeRpc([wallet(BEFORE), null, null], [wallet(BEFORE + WITHDRAW - SIGNATURE_FEE_LAMPORTS - 1n), null, null]);
    await expect(run(rpc)).rejects.toThrow(/more SOL/);
    // What a fixed allowance used to let through: a venue quietly taking a little SOL.
    const { rpc: skimmed } = fakeRpc([wallet(BEFORE), null, null], [wallet(BEFORE + WITHDRAW - SIGNATURE_FEE_LAMPORTS - 100_000n), null, null]);
    await expect(run(skimmed)).rejects.toThrow(/more SOL/);
    const { rpc: silent } = fakeRpc([wallet(BEFORE), null, null], null);
    await expect(run(silent)).rejects.toThrow(/did not report/);
  });

  it("allows the rent of an account it was checked to create, only while that account stays open", async () => {
    const created = { createdAccounts: [w.wrappedSol], priorityFeeLamports: 0n };
    const kept = (lamports: bigint) => fakeRpc([wallet(BEFORE), null, null], [wallet(BEFORE + WITHDRAW - SIGNATURE_FEE_LAMPORTS - RENT), null, token(0n, undefined, undefined, lamports)]);
    await expect(run(kept(RENT).rpc, created)).resolves.toBeUndefined();
    // A created account holding more than rent does not stretch the allowance.
    const { rpc: overfilled } = fakeRpc(
      [wallet(BEFORE), null, null],
      [wallet(BEFORE + WITHDRAW - SIGNATURE_FEE_LAMPORTS - RENT - 1n), null, token(0n, undefined, undefined, RENT + 5_000_000n)],
    );
    await expect(run(overfilled, created)).rejects.toThrow(/more SOL/);
    // Created and closed again within the transaction: no rent is allowed.
    const { rpc: closed } = fakeRpc([wallet(BEFORE), null, null], [wallet(BEFORE + WITHDRAW - SIGNATURE_FEE_LAMPORTS - RENT), null, null]);
    await expect(run(closed, created)).rejects.toThrow(/more SOL/);
  });

  it("allows no rent for an idempotent create of an account that already existed", async () => {
    // The route names the user's existing wrapped SOL account as created, then moves one rent's worth away.
    const created = { createdAccounts: [w.wrappedSol], priorityFeeLamports: 0n };
    const { rpc } = fakeRpc(
      [wallet(BEFORE), null, token(0n)],
      [wallet(BEFORE + WITHDRAW - SIGNATURE_FEE_LAMPORTS - RENT), null, token(0n)],
    );
    await expect(run(rpc, created)).rejects.toThrow(/more SOL/);
  });

  it("rejects losing tokens or gaining a delegate on the user's token accounts", async () => {
    const ok = wallet(BEFORE + WITHDRAW);
    const { rpc: drained } = fakeRpc([wallet(BEFORE), token(7n), null], [ok, token(6n), null]);
    await expect(run(drained)).rejects.toThrow(/takes tokens/);
    const { rpc: delegated } = fakeRpc([wallet(BEFORE), token(7n), null], [ok, token(7n, w.stranger), null]);
    await expect(run(delegated)).rejects.toThrow(/who controls/);
    const { rpc: closed } = fakeRpc([wallet(BEFORE), token(0n), null], [ok, null, null]);
    await expect(run(closed)).rejects.toThrow(/closes/);
  });

  it("rejects a venue draining another token account of the user's that it writes to", async () => {
    const other = await fresh();
    const runWith = (rpc: RpcClient) =>
      assertSettlementSimulation(rpc, w.wallet, "AA==", WITHDRAW, [w.quoteAccount, w.wrappedSol], [other, w.wallet], noCosts);
    const ok = wallet(BEFORE + WITHDRAW);
    const { rpc: drained, calls } = fakeRpc([wallet(BEFORE), null, null, token(500n)], [ok, null, null, token(0n)]);
    await expect(runWith(drained)).rejects.toThrow(/takes tokens/);
    expect(calls[0]).toMatchObject({ accounts: { addresses: [w.wallet, w.quoteAccount, w.wrappedSol, other] } });
    const { rpc: delegated } = fakeRpc([wallet(BEFORE), null, null, token(500n)], [ok, null, null, token(500n, w.stranger)]);
    await expect(runWith(delegated)).rejects.toThrow(/who controls/);
    // A pool's token account belongs to someone else, and the swap moving its tokens is expected.
    const { rpc: pool } = fakeRpc([wallet(BEFORE), null, null, token(500n, undefined, w.stranger)], [ok, null, null, token(0n, undefined, w.stranger)]);
    await expect(runWith(pool)).resolves.toBeUndefined();
  });

  it("requires a closed wrapped SOL account's SOL to come back to the wallet", async () => {
    const WRAPPED = 3_000_000n;
    const pre = [wallet(BEFORE), null, token(WRAPPED, undefined, undefined, RENT + WRAPPED)];
    const refund = RENT + WRAPPED;
    const { rpc: back } = fakeRpc(pre, [wallet(BEFORE + WITHDRAW + refund), null, null]);
    await expect(run(back)).resolves.toBeUndefined();
    // Only the rent coming back, with the wrapped 0.003 SOL kept elsewhere, is refused.
    const { rpc: rentOnly } = fakeRpc(pre, [wallet(BEFORE + WITHDRAW + RENT - SIGNATURE_FEE_LAMPORTS), null, null]);
    await expect(run(rentOnly)).rejects.toThrow(/more SOL/);
    const { rpc: lost } = fakeRpc(pre, [wallet(BEFORE + WITHDRAW + refund - SIGNATURE_FEE_LAMPORTS - 1n), null, null]);
    await expect(run(lost)).rejects.toThrow(/more SOL/);
  });
});

describe("assertNoOtherUserTokenAccounts", () => {
  const RENT = 2_039_280n;

  function account(owner: string, program = TOKEN_PROGRAM, delegate?: string) {
    const data = new Uint8Array(165);
    data.set(getAddressEncoder().encode(address(owner)), 32);
    if (delegate) {
      data[72] = 1;
      data.set(getAddressEncoder().encode(address(delegate)), 76);
    }
    return { lamports: RENT, owner: program, data: [Buffer.from(data).toString("base64"), "base64"] };
  }

  const rpcWith = (accounts: unknown[]) =>
    ({ getMultipleAccounts: () => ({ send: async () => ({ context: { slot: 1n }, value: accounts }) }) }) as unknown as RpcClient;

  it("refuses a venue instruction that writes to another token account the user owns", async () => {
    const userUsdt = await fresh();
    const venue = venueInstructions([
      {
        programAddress: w.venueProgram,
        accounts: [
          { address: w.wallet, role: AccountRole.WRITABLE_SIGNER },
          { address: userUsdt, role: AccountRole.WRITABLE },
        ],
        data: Uint8Array.from([7]),
      },
    ]);
    // The swap itself passes the instruction checks: only the account's owner shows the problem.
    const swap = assertSettlementSwap([await swapIx({ venue })], expectation());
    expect(swap.amountIn).toBe(2_000_000n);
    await expect(assertNoOtherUserTokenAccounts(rpcWith([null, account(w.wallet)]), w.wallet, [w.pool, userUsdt])).rejects.toThrow(
      /another of the user's token accounts/,
    );
  });

  it("recognises accounts of the real SPL Token program, as published on chain", async () => {
    // Typed out on purpose: if the program id the checks use ever drifts from the real one, the guard
    // would stop seeing the user's classic token accounts (cbBTC, USDC, wrapped SOL) and this fails.
    const realTokenProgram = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
    await expect(assertNoOtherUserTokenAccounts(rpcWith([account(w.wallet, realTokenProgram)]), w.wallet, [w.pool])).rejects.toThrow(
      /another of the user's token accounts/,
    );
  });

  it("refuses Token-2022 accounts and accounts the user is delegate for", async () => {
    await expect(assertNoOtherUserTokenAccounts(rpcWith([account(w.wallet, TOKEN_2022_PROGRAM)]), w.wallet, [w.pool])).rejects.toBeInstanceOf(
      SettlementRejected,
    );
    await expect(assertNoOtherUserTokenAccounts(rpcWith([account(w.stranger, TOKEN_PROGRAM, w.wallet)]), w.wallet, [w.pool])).rejects.toBeInstanceOf(
      SettlementRejected,
    );
  });

  it("accepts pools, missing accounts and non-token accounts that hold the user's key", async () => {
    const accounts = [account(w.stranger), null, account(w.wallet, w.venueProgram)];
    await expect(assertNoOtherUserTokenAccounts(rpcWith(accounts), w.wallet, [w.pool, w.stranger, w.trader])).resolves.toBeUndefined();
  });

  it("refuses a transaction that touches more accounts than can be checked", async () => {
    const many = Array.from({ length: 101 }, () => w.pool);
    await expect(assertNoOtherUserTokenAccounts(rpcWith([]), w.wallet, many)).rejects.toThrow(/too many accounts/);
  });
});

describe("assertWalletCoversSettlement", () => {
  const RESERVE = 400_000n;
  const rpcWith = (accounts: unknown[]) =>
    ({ getMultipleAccounts: () => ({ send: async () => ({ context: { slot: 1n }, value: accounts }) }) }) as unknown as RpcClient;
  const wallet = (lamports: bigint) => ({ lamports, owner: SYSTEM, data: ["", "base64"] });

  it("counts the rent of a token account the venue creates for wrapping SOL", async () => {
    const createWrapped: Instruction = {
      programAddress: address(ATA_PROGRAM),
      accounts: [
        { address: w.wallet, role: AccountRole.WRITABLE_SIGNER },
        { address: w.wrappedSol, role: AccountRole.WRITABLE },
        { address: w.wallet, role: AccountRole.READONLY },
        { address: address(WSOL_MINT), role: AccountRole.READONLY },
        { address: address(SYSTEM), role: AccountRole.READONLY },
        { address: address(TOKEN_PROGRAM), role: AccountRole.READONLY },
      ],
      data: Uint8Array.from([1]),
    };
    const swap = await swapIx({ venue: venueInstructions([createWrapped]) });
    expect(assertSettlementSwap([ataCreate(), swap], expectation()).createdAccounts).toEqual([w.quoteAccount, w.wrappedSol]);
  });

  it("refuses a wallet holding only the reserve when a token account must be created", async () => {
    const plan = { createdAccounts: [w.quoteAccount], priorityFeeLamports: 1_000n };
    const failure = assertWalletCoversSettlement(rpcWith([wallet(RESERVE), null]), w.wallet, plan);
    await expect(failure).rejects.toBeInstanceOf(SettlementNeedsSol);
    await expect(failure).rejects.toMatchObject({
      neededLamports: SIGNATURE_FEE_LAMPORTS + 1_000n + TOKEN_ACCOUNT_RENT_LAMPORTS,
      walletLamports: RESERVE,
    });
  });

  it("passes when the token account already exists or the wallet can pay", async () => {
    const plan = { createdAccounts: [w.quoteAccount], priorityFeeLamports: 1_000n };
    const existing = { lamports: TOKEN_ACCOUNT_RENT_LAMPORTS, owner: TOKEN_PROGRAM, data: ["", "base64"] };
    await expect(assertWalletCoversSettlement(rpcWith([wallet(RESERVE), existing]), w.wallet, plan)).resolves.toBeUndefined();
    await expect(assertWalletCoversSettlement(rpcWith([wallet(3_000_000n), null]), w.wallet, plan)).resolves.toBeUndefined();
  });

  it("prices the priority fee at the capped price over the limit set", () => {
    expect(maxPriorityFeeLamports(null, null)).toBe(0n);
    expect(maxPriorityFeeLamports(200_000, 1_000n)).toBe(300n);
    expect(maxPriorityFeeLamports(null, MAX_MICRO_LAMPORTS_PER_UNIT * 5n)).toBe(1_400_000n);
  });
});
