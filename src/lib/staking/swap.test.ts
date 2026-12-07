import { AccountRole, address, generateKeyPairSigner, getAddressEncoder, type Address } from "@solana/kit";
import { beforeAll, describe, expect, it } from "vitest";
import type { RpcClient } from "@/lib/phoenix/settlement";
import fixture from "./fixtures/jupiter-stake.json";
import { stakeToken } from "./tokens";
import {
  JUPITER_PROGRAM,
  MAX_COMPUTE_UNITS,
  MAX_PRIORITY_FEE_LAMPORTS,
  StakeRejected,
  WRAPPED_SOL_MINT,
  assertStakeSimulation,
  assertStakeSwap,
  decodeRoute,
  planStakeSwap,
  priorityFeeLamports,
  priorityPrice,
  routeMinimumOut,
  stakeAccounts,
  stakeBudgetInstructions,
  type JupiterInstruction,
  type JupiterSwapInstructions,
  type StakeDirection,
  type StakeExpectation,
  type StakePlan,
} from "./swap";

const JITOSOL_MINT = stakeToken("jitosol").mint;

const COMPUTE_BUDGET = "ComputeBudget111111111111111111111111111111";
const SYSTEM = "11111111111111111111111111111111";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const ATA = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const RENT = 2_039_280n;
const FEE = 5_000n;

const ROUTE = [0xe5, 0x17, 0xcb, 0x97, 0x7a, 0xe3, 0xad, 0x2a];
const SHARED = [0xc1, 0x20, 0x9b, 0x33, 0x41, 0xd6, 0x9c, 0x81];
const EXACT_OUT = [0xd0, 0x33, 0xef, 0x97, 0x7b, 0x2b, 0xed, 0x5c];

const STAKE_IN = 100_000_000n; // 0.1 SOL
const QUOTED_OUT = 76_000_000n; // JitoSOL atoms
const SLIPPAGE = 50n;
const GUARANTEED = (QUOTED_OUT * (10_000n - SLIPPAGE)) / 10_000n;

const fresh = async () => (await generateKeyPairSigner()).address;

interface World {
  authority: string;
  wrappedSolAccount: string;
  tokenAccount: string;
  tokenMint: string;
  stranger: string;
  strangerToken: string;
  eventAuthority: string;
  pool: string;
}

let w: World;
beforeAll(async () => {
  const authority = await fresh();
  const accounts = await stakeAccounts(authority, JITOSOL_MINT);
  w = {
    ...accounts,
    stranger: await fresh(),
    strangerToken: await fresh(),
    eventAuthority: await fresh(),
    pool: await fresh(),
  };
});

const b64 = (bytes: number[]) => Buffer.from(bytes).toString("base64");
const u16 = (v: number) => [v & 0xff, (v >> 8) & 0xff];
const u32 = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
const u64 = (v: bigint) => Array.from({ length: 8 }, (_, i) => Number((v >> BigInt(8 * i)) & 0xffn));
const meta = (pubkey: string, isSigner = false, isWritable = false) => ({ pubkey, isSigner, isWritable });

interface RouteOptions {
  kind?: "route" | "shared";
  discriminator?: number[];
  inAmount?: bigint;
  quotedOut?: bigint;
  slippage?: number;
  platformFee?: number;
  accounts?: (keys: ReturnType<typeof meta>[]) => ReturnType<typeof meta>[];
}

function routeIx(direction: StakeDirection, o: RouteOptions = {}): JupiterInstruction {
  const kind = o.kind ?? "route";
  const source = direction === "stake" ? w.wrappedSolAccount : w.tokenAccount;
  const destination = direction === "stake" ? w.tokenAccount : w.wrappedSolAccount;
  const inMint = direction === "stake" ? WRAPPED_SOL_MINT : JITOSOL_MINT;
  const outMint = direction === "stake" ? JITOSOL_MINT : WRAPPED_SOL_MINT;
  const plan = [...u32(1), 0xa5, 0x01, 100, 0, 1];
  const tail = [...u64(o.inAmount ?? STAKE_IN), ...u64(o.quotedOut ?? QUOTED_OUT), ...u16(o.slippage ?? Number(SLIPPAGE)), o.platformFee ?? 0];
  const disc = o.discriminator ?? (kind === "route" ? ROUTE : SHARED);
  const data = kind === "route" ? [...disc, ...plan, ...tail] : [...disc, 3, ...plan, ...tail];
  let accounts =
    kind === "route"
      ? [
          meta(TOKEN),
          meta(w.authority, true),
          meta(source, false, true),
          meta(destination, false, true),
          meta(JUPITER_PROGRAM),
          meta(outMint),
          meta(JUPITER_PROGRAM),
          meta(w.eventAuthority),
          meta(JUPITER_PROGRAM),
          meta(w.pool, false, true),
        ]
      : [
          meta(TOKEN),
          meta(w.eventAuthority),
          meta(w.authority, true),
          meta(source, false, true),
          meta(w.pool, false, true),
          meta(w.pool, false, true),
          meta(destination, false, true),
          meta(inMint),
          meta(outMint),
          meta(JUPITER_PROGRAM),
          meta(JUPITER_PROGRAM),
          meta(w.eventAuthority),
          meta(JUPITER_PROGRAM),
        ];
  if (o.accounts) accounts = o.accounts(accounts);
  return { programId: JUPITER_PROGRAM, accounts, data: b64(data) };
}

const createAta = (account: string, mint: string, payer = w.authority, owner = w.authority, idempotent = true): JupiterInstruction => ({
  programId: ATA,
  accounts: [meta(payer, true, true), meta(account, false, true), meta(owner), meta(mint), meta(SYSTEM), meta(TOKEN)],
  data: b64(idempotent ? [1] : []),
});
const wrap = (lamports = STAKE_IN, to = w.wrappedSolAccount, from = w.authority): JupiterInstruction => ({
  programId: SYSTEM,
  accounts: [meta(from, true, true), meta(to, false, true)],
  data: b64([...u32(2), ...u64(lamports)]),
});
const sync = (account = w.wrappedSolAccount): JupiterInstruction => ({ programId: TOKEN, accounts: [meta(account, false, true)], data: b64([17]) });
const unwrap = (destination = w.authority): JupiterInstruction => ({
  programId: TOKEN,
  accounts: [meta(w.wrappedSolAccount, false, true), meta(destination, false, true), meta(w.authority, true)],
  data: b64([9]),
});
const limitIx = (units: number): JupiterInstruction => ({ programId: COMPUTE_BUDGET, accounts: [], data: b64([2, ...u32(units)]) });
const priceIx = (micro: bigint): JupiterInstruction => ({ programId: COMPUTE_BUDGET, accounts: [], data: b64([3, ...u64(micro)]) });

function stakeResponse(over: Partial<JupiterSwapInstructions> = {}, route: RouteOptions = {}): JupiterSwapInstructions {
  return {
    tokenLedgerInstruction: null,
    computeBudgetInstructions: [limitIx(170_000), priceIx(9_000n)],
    setupInstructions: [createAta(w.wrappedSolAccount, WRAPPED_SOL_MINT), createAta(w.tokenAccount, JITOSOL_MINT), wrap(), sync()],
    swapInstruction: routeIx("stake", route),
    cleanupInstruction: unwrap(),
    otherInstructions: [],
    addressLookupTableAddresses: [],
    ...over,
  };
}

function unstakeResponse(over: Partial<JupiterSwapInstructions> = {}, route: RouteOptions = {}): JupiterSwapInstructions {
  return {
    computeBudgetInstructions: [limitIx(200_000)],
    setupInstructions: [createAta(w.wrappedSolAccount, WRAPPED_SOL_MINT)],
    swapInstruction: routeIx("unstake", { inAmount: 50_000_000n, quotedOut: 65_000_000n, ...route }),
    cleanupInstruction: unwrap(),
    ...over,
  };
}

const expectStake = (over: Partial<StakeExpectation> = {}): StakeExpectation => ({
  authority: w.authority,
  wrappedSolAccount: w.wrappedSolAccount,
  tokenAccount: w.tokenAccount,
  tokenMint: w.tokenMint,
  direction: "stake",
  amountIn: STAKE_IN,
  minOut: 75_000_000n,
  maxSlippageBps: SLIPPAGE,
  ...over,
});
const expectUnstake = (over: Partial<StakeExpectation> = {}) =>
  expectStake({ direction: "unstake", amountIn: 50_000_000n, minOut: 64_000_000n, ...over });

describe("decodeRoute", () => {
  it("reads the amounts from the fixed tail of both exact-in routes", () => {
    for (const kind of ["route", "shared"] as const) {
      const data = Array.from(Buffer.from(routeIx("stake", { kind }).data, "base64"));
      expect(decodeRoute(data)).toEqual({ kind, inAmount: STAKE_IN, quotedOutAmount: QUOTED_OUT, slippageBps: SLIPPAGE, platformFeeBps: 0 });
    }
  });

  it("reads Jupiter's real answer", () => {
    const route = decodeRoute(Array.from(Buffer.from(fixture.response.swapInstruction.data, "base64")));
    expect(route.kind).toBe("route");
    expect(route.inAmount).toBe(BigInt(fixture.quote.inAmount));
    expect(route.slippageBps).toBe(BigInt(fixture.quote.slippageBps));
    expect(routeMinimumOut(route)).toBeGreaterThanOrEqual(BigInt(fixture.quote.otherAmountThreshold) - 1n);
  });

  it("refuses exact-out routes, unknown instructions and truncated data", () => {
    expect(() => decodeRoute(Array.from(Buffer.from(routeIx("stake", { discriminator: EXACT_OUT }).data, "base64")))).toThrow(/exact-in/);
    expect(() => decodeRoute([1, 2, 3])).toThrow(/exact-in/);
    expect(() => decodeRoute([...ROUTE, 1, 0, 0, 0, 0xa5, 1, 100, 0, 1, 2])).toThrow(/truncated/);
    expect(() => decodeRoute([...ROUTE, 0, 0, 0, 0, ...new Array(19).fill(0)])).toThrow(/number of steps/);
  });

  // Jupiter's program reads the amounts right after the route plan and ignores anything after them.
  const tail = (inAmount: bigint, quotedOut: bigint, slippage: number) => [...u64(inAmount), ...u64(quotedOut), ...u16(slippage), 0];
  const oneStep = (variant: number[]) => [...u32(1), ...variant, 100, 0, 1];

  it("refuses a route padded with a second set of amounts after the real ones", () => {
    const real = tail(STAKE_IN, 1n, 10_000);
    const decoy = tail(STAKE_IN, QUOTED_OUT, Number(SLIPPAGE));
    expect(() => decodeRoute([...ROUTE, ...oneStep([0xa5, 1]), ...real, ...decoy])).toThrow(/trailing bytes/);
    // Read in place, the real amounts are what Latch sees and refuses.
    const plain = decodeRoute([...ROUTE, ...oneStep([0xa5, 1]), ...real]);
    expect(plain).toMatchObject({ quotedOutAmount: 1n, slippageBps: 10_000n });
  });

  it("refuses route steps it cannot size: dynamic ones and any added after Latch's table", () => {
    const amounts = tail(STAKE_IN, QUOTED_OUT, 50);
    expect(() => decodeRoute([...ROUTE, ...oneStep([111]), ...amounts])).toThrow(/cannot read/);
    expect(() => decodeRoute([...ROUTE, ...oneStep([250]), ...amounts])).toThrow(/cannot read/);
  });

  it("sizes steps with variable payloads exactly, across several steps", () => {
    const amounts = tail(STAKE_IN, QUOTED_OUT, 50);
    // 120 JupiterRfqV2: side, then bytes. 47 WhirlpoolSwapV2: bool, then an optional slice list.
    const rfq = [120, 1, ...u32(3), 7, 7, 7];
    const whirlpoolSome = [47, 0, 1, ...u32(2), 1, 2, 3, 4];
    const whirlpoolNone = [47, 1, 0];
    const data = [...ROUTE, ...u32(3), ...rfq, 50, 0, 1, ...whirlpoolSome, 25, 1, 2, ...whirlpoolNone, 25, 1, 2, ...amounts];
    expect(decodeRoute(data)).toMatchObject({ inAmount: STAKE_IN, quotedOutAmount: QUOTED_OUT });
    const badOption = [...ROUTE, ...oneStep([47, 1, 2]), ...amounts];
    expect(() => decodeRoute(badOption)).toThrow(/invalid option/);
  });

  it("works out the on-chain minimum the way Jupiter does, rounding down", () => {
    expect(routeMinimumOut({ quotedOutAmount: 10_001n, slippageBps: 50n })).toBe(9_950n);
    expect(routeMinimumOut({ quotedOutAmount: 1_000n, slippageBps: 0n })).toBe(1_000n);
  });
});

describe("assertStakeSwap", () => {
  it("accepts a stake that wraps the SOL, swaps it into the user's JitoSOL account and unwraps", () => {
    const swap = assertStakeSwap(stakeResponse(), expectStake());
    expect(swap.guaranteedOut).toBe(GUARANTEED);
    expect(swap.computeUnitLimit).toBe(170_000);
    expect(swap.microLamportsPerUnit).toBe(9_000n);
    expect(swap.createdAccounts).toEqual([w.wrappedSolAccount, w.tokenAccount]);
    // Compute budget is dropped here and rebuilt by Latch: setup (4), swap, cleanup.
    expect(swap.instructions).toHaveLength(6);
  });

  it("accepts the shared-accounts route too", () => {
    expect(assertStakeSwap(stakeResponse({}, { kind: "shared" }), expectStake()).guaranteedOut).toBe(GUARANTEED);
  });

  it("accepts an unstake with no SOL moved and the wrapped SOL closed back to the user", () => {
    const swap = assertStakeSwap(unstakeResponse(), expectUnstake());
    expect(swap.guaranteedOut).toBe((65_000_000n * 9_950n) / 10_000n);
    expect(swap.createdAccounts).toEqual([w.wrappedSolAccount]);
  });

  it("accepts Jupiter's real answer for its own user", async () => {
    const accounts = await stakeAccounts(fixture.user, JITOSOL_MINT);
    const expected: StakeExpectation = {
      ...accounts,
      direction: "stake",
      amountIn: BigInt(fixture.quote.inAmount),
      minOut: BigInt(fixture.quote.otherAmountThreshold) - 1n,
      maxSlippageBps: 50n,
    };
    const swap = assertStakeSwap(fixture.response as JupiterSwapInstructions, expected);
    expect(swap.guaranteedOut).toBeGreaterThanOrEqual(expected.minOut);
    // The same answer is refused for any other wallet.
    expect(() => assertStakeSwap(fixture.response as JupiterSwapInstructions, expectStake({ amountIn: expected.amountIn, minOut: 1n }))).toThrow();
  });

  it("refuses a token ledger or extra instructions Latch never asked for", () => {
    expect(() => assertStakeSwap(stakeResponse({ tokenLedgerInstruction: sync() }), expectStake())).toThrow(/token ledger/);
    expect(() => assertStakeSwap(stakeResponse({ otherInstructions: [sync()] }), expectStake())).toThrow(/did not ask/);
  });

  it("refuses any instruction needing a signer other than the user", () => {
    const stolen = wrap(STAKE_IN, w.wrappedSolAccount, w.stranger);
    expect(() => assertStakeSwap(stakeResponse({ setupInstructions: [stolen, sync()] }), expectStake())).toThrow(/unexpected signer/);
    const cosigned = routeIx("stake", { accounts: (keys) => [...keys, meta(w.stranger, true)] });
    expect(() => assertStakeSwap(stakeResponse({ swapInstruction: cosigned }), expectStake())).toThrow(/unexpected signer/);
  });

  it("refuses unknown compute budget instructions and budget instructions for other programs", () => {
    const odd = { programId: COMPUTE_BUDGET, accounts: [], data: b64([9, 9]) };
    expect(() => assertStakeSwap(stakeResponse({ computeBudgetInstructions: [odd] }), expectStake())).toThrow(/compute budget/);
    const hugeHeap = { programId: COMPUTE_BUDGET, accounts: [], data: b64([1, ...u32(1024 * 1024)]) };
    expect(() => assertStakeSwap(stakeResponse({ computeBudgetInstructions: [hugeHeap] }), expectStake())).toThrow(/compute budget/);
    expect(() => assertStakeSwap(stakeResponse({ computeBudgetInstructions: [sync()] }), expectStake())).toThrow(/another program/);
  });

  it("refuses creating a token account that is not the user's own wrapped SOL or JitoSOL account", () => {
    const cases = [
      createAta(w.tokenAccount, JITOSOL_MINT, w.authority, w.stranger),
      createAta(w.strangerToken, JITOSOL_MINT),
      createAta(w.tokenAccount, "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
      createAta(w.wrappedSolAccount, JITOSOL_MINT),
      { ...createAta(w.tokenAccount, JITOSOL_MINT), data: b64([2]) },
    ];
    for (const bad of cases) {
      expect(() => assertStakeSwap(stakeResponse({ setupInstructions: [bad, wrap(), sync()] }), expectStake())).toThrow();
    }
    const twice = [createAta(w.tokenAccount, JITOSOL_MINT), createAta(w.tokenAccount, JITOSOL_MINT, w.authority, w.authority, false), wrap(), sync()];
    expect(() => assertStakeSwap(stakeResponse({ setupInstructions: twice }), expectStake())).toThrow(/twice/);
  });

  it("refuses moving SOL anywhere but the user's wrapped SOL account, any amount but the stake, or twice", () => {
    const run = (setup: JupiterInstruction[]) => () => assertStakeSwap(stakeResponse({ setupInstructions: setup }), expectStake());
    expect(run([wrap(STAKE_IN, w.stranger), sync()])).toThrow(/somewhere other/);
    expect(run([wrap(STAKE_IN + 1n), sync()])).toThrow(/different amount/);
    expect(run([wrap(), wrap(), sync()])).toThrow(/twice/);
    const allocate = { programId: SYSTEM, accounts: [meta(w.authority, true, true)], data: b64([...u32(8), ...u64(0n)]) };
    expect(run([allocate])).toThrow(/system instruction/);
    // Unstaking has no reason to move SOL at all.
    expect(() => assertStakeSwap(unstakeResponse({ setupInstructions: [wrap(1n)] }), expectUnstake())).toThrow(/never needs/);
  });

  it("refuses setup instructions for any other program or token instruction", () => {
    const transfer = { programId: TOKEN, accounts: [meta(w.tokenAccount, false, true), meta(w.strangerToken, false, true), meta(w.authority, true)], data: b64([3, ...u64(1n)]) };
    expect(() => assertStakeSwap(stakeResponse({ setupInstructions: [transfer] }), expectStake())).toThrow(/unexpected program/);
    expect(() => assertStakeSwap(stakeResponse({ setupInstructions: [sync(w.strangerToken)] }), expectStake())).toThrow(/unexpected program/);
    const memo = { programId: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", accounts: [], data: b64([1]) };
    expect(() => assertStakeSwap(stakeResponse({ setupInstructions: [memo] }), expectStake())).toThrow(/unexpected program/);
  });

  it("refuses a swap through any program but Jupiter, or a route Latch cannot read", () => {
    const other = { ...routeIx("stake"), programId: w.stranger };
    expect(() => assertStakeSwap(stakeResponse({ swapInstruction: other }), expectStake())).toThrow(/unexpected program/);
    expect(() => assertStakeSwap(stakeResponse({}, { discriminator: EXACT_OUT }), expectStake())).toThrow(/exact-in/);
  });

  it("refuses a swap of a different amount, with a fee, with more slippage or too little out", () => {
    expect(() => assertStakeSwap(stakeResponse({}, { inAmount: STAKE_IN + 1n }), expectStake())).toThrow(/different amount/);
    expect(() => assertStakeSwap(stakeResponse({}, { platformFee: 1 }), expectStake())).toThrow(/platform fee/);
    expect(() => assertStakeSwap(stakeResponse({}, { slippage: 51 }), expectStake())).toThrow(/slippage/);
    expect(() => assertStakeSwap(stakeResponse(), expectStake({ minOut: GUARANTEED + 1n }))).toThrow(/too little/);
    expect(assertStakeSwap(stakeResponse(), expectStake({ minOut: GUARANTEED })).guaranteedOut).toBe(GUARANTEED);
  });

  it("refuses a route that pays out, or takes from, accounts other than the user's own", () => {
    const swap = (index: number, pubkey: string, kind: "route" | "shared" = "route") =>
      stakeResponse({}, { kind, accounts: (keys) => keys.map((key, i) => (i === index ? { ...key, pubkey } : key)) });
    const run = (response: JupiterSwapInstructions) => () => assertStakeSwap(response, expectStake());
    expect(run(swap(0, w.stranger))).toThrow(/token program/);
    expect(run(swap(1, w.stranger))).toThrow();
    expect(run(swap(2, w.strangerToken))).toThrow(/source account/);
    expect(run(swap(3, w.strangerToken))).toThrow(/destination account/);
    expect(run(swap(4, w.strangerToken))).toThrow(/payout account/);
    expect(run(swap(5, WRAPPED_SOL_MINT))).toThrow(/destination mint/);
    expect(run(swap(6, w.strangerToken))).toThrow(/platform fee account/);
    expect(run(swap(8, w.stranger))).toThrow(/program account/);
    // An explicit payout to the user's own account is the same as none.
    expect(() => assertStakeSwap(swap(4, w.tokenAccount), expectStake())).not.toThrow();

    expect(run(swap(2, w.stranger, "shared"))).toThrow();
    expect(run(swap(3, w.strangerToken, "shared"))).toThrow(/source account/);
    expect(run(swap(6, w.strangerToken, "shared"))).toThrow(/destination account/);
    expect(run(swap(7, JITOSOL_MINT, "shared"))).toThrow(/source mint/);
    expect(run(swap(8, WRAPPED_SOL_MINT, "shared"))).toThrow(/destination mint/);
    expect(run(swap(9, w.strangerToken, "shared"))).toThrow(/platform fee account/);
    expect(run(swap(12, w.stranger, "shared"))).toThrow(/program account/);
    // The signer flag must be set on the user, not just the address present.
    const unsigned = stakeResponse({}, { accounts: (keys) => keys.map((key, i) => (i === 1 ? { ...key, isSigner: false } : key)) });
    expect(run(unsigned)).toThrow(/signer/);
  });

  it("refuses a stake swap pointed the wrong way round", () => {
    expect(() => assertStakeSwap(unstakeResponse({}, { inAmount: STAKE_IN }), expectStake())).toThrow();
    expect(() => assertStakeSwap(stakeResponse({ setupInstructions: [] }, { inAmount: 50_000_000n }), expectUnstake())).toThrow();
  });

  it("refuses a cleanup that sends the wrapped SOL elsewhere or does anything else", () => {
    expect(() => assertStakeSwap(stakeResponse({ cleanupInstruction: unwrap(w.stranger) }), expectStake())).toThrow(/cleanup/);
    expect(() => assertStakeSwap(stakeResponse({ cleanupInstruction: sync() }), expectStake())).toThrow(/cleanup/);
    const closeJito = { ...unwrap(), accounts: [meta(w.tokenAccount, false, true), meta(w.authority, false, true), meta(w.authority, true)] };
    expect(() => assertStakeSwap(stakeResponse({ cleanupInstruction: closeJito }), expectStake())).toThrow(/cleanup/);
  });

  it("refuses malformed instruction data", () => {
    const bad = { ...routeIx("stake"), data: "not base64!" };
    expect(() => assertStakeSwap(stakeResponse({ swapInstruction: bad }), expectStake())).toThrow(/base64/);
  });
});

describe("compute budget", () => {
  it("always sets the limit, capped at the network maximum", () => {
    const [limit] = stakeBudgetInstructions(null, null);
    expect(Array.from(limit.data!)).toEqual([2, ...u32(MAX_COMPUTE_UNITS)]);
    expect(stakeBudgetInstructions(5_000_000, null)[0].data![1]).toBe(MAX_COMPUTE_UNITS & 0xff);
    expect(stakeBudgetInstructions(200_000, null)).toHaveLength(1);
  });

  it("keeps Jupiter's price when cheap and lowers it so the whole fee stays within the cap", () => {
    expect(priorityPrice(200_000, 9_000n)).toBe(9_000n);
    expect(priorityPrice(200_000, 0n)).toBe(0n);
    expect(priorityPrice(200_000, 10_000_000_000n)).toBe((MAX_PRIORITY_FEE_LAMPORTS * 1_000_000n) / 200_000n);
    for (const [limit, price] of [
      [200_000, 10n ** 12n],
      [null, 10n ** 12n],
      [1, 10n ** 12n],
      [1_400_000, 71_428n],
    ] as const) {
      expect(priorityFeeLamports(limit, price)).toBeLessThanOrEqual(MAX_PRIORITY_FEE_LAMPORTS);
    }
    const [, price] = stakeBudgetInstructions(200_000, 10n ** 12n);
    expect(Array.from(price.data!)).toEqual([3, ...u64(500_000n)]);
  });
});

describe("planStakeSwap", () => {
  it("rebuilds the budget, keeps the swap's order and lists every account it can write besides the user's own", () => {
    const plan = planStakeSwap({ ...stakeResponse(), addressLookupTableAddresses: [w.pool] }, expectStake());
    expect(plan.lookupTables).toEqual([w.pool]);
    expect(plan.instructions.map((ix) => ix.programAddress)).toEqual([COMPUTE_BUDGET, COMPUTE_BUDGET, ATA, ATA, SYSTEM, TOKEN, JUPITER_PROGRAM, TOKEN]);
    expect(plan.writableAccounts).toEqual([w.pool]);
    expect(plan.createdAccounts).toEqual([w.wrappedSolAccount, w.tokenAccount]);
    expect(plan.priorityFeeLamports).toBe((170_000n * 9_000n + 999_999n) / 1_000_000n);
    expect(plan.instructions[6].accounts?.[1]).toEqual({ address: w.authority, role: AccountRole.READONLY_SIGNER });
  });

  it("falls back to Jupiter's own limit field when it sent no limit instruction", () => {
    const plan = planStakeSwap({ ...stakeResponse({ computeBudgetInstructions: [priceIx(1_000n)] }), computeUnitLimit: 300_000 }, expectStake());
    expect(Array.from(plan.instructions[0].data!)).toEqual([2, ...u32(300_000)]);
  });
});

describe("assertStakeSimulation", () => {
  type Raw = { lamports: bigint; owner: string; data: [string, "base64"] } | null;
  const wallet = (lamports: bigint): Raw => ({ lamports, owner: SYSTEM, data: ["", "base64"] });
  function token(amount: bigint, lamports = RENT, delegate?: string, owner = w.authority): Raw {
    const data = new Uint8Array(165);
    data.set(getAddressEncoder().encode(address(owner)), 32);
    new DataView(data.buffer).setBigUint64(64, amount, true);
    if (delegate) {
      data[72] = 1;
      data.set(getAddressEncoder().encode(address(delegate)), 76);
    }
    return { lamports, owner: TOKEN, data: [Buffer.from(data).toString("base64"), "base64"] };
  }
  // How a simulation reports an account the transaction closed.
  const closed: Raw = { lamports: 0n, owner: SYSTEM, data: ["", "base64"] };

  function fakeRpc(pre: Raw[], post: Raw[] | null, err: unknown = null) {
    const calls: unknown[] = [];
    const rpc = {
      getMultipleAccounts: () => ({ send: async () => ({ context: { slot: 42n }, value: pre }) }),
      simulateTransaction: (_tx: string, config: unknown) => {
        calls.push(config);
        return { send: async () => ({ value: { err, logs: [], accounts: post } }) };
      },
    } as unknown as RpcClient;
    return { rpc, calls };
  }

  const BEFORE = 1_000_000_000n;
  const plan = (over: Partial<StakePlan> = {}): StakePlan => ({
    ...expectStake(),
    instructions: [],
    lookupTables: [],
    guaranteedOut: GUARANTEED,
    createdAccounts: [address(w.wrappedSolAccount), address(w.tokenAccount)],
    priorityFeeLamports: 1_000n,
    writableAccounts: [],
    ...over,
  });
  const unstakePlan = (over: Partial<StakePlan> = {}) => plan({ ...expectUnstake(), guaranteedOut: 64_000_000n, createdAccounts: [address(w.wrappedSolAccount)], ...over });
  const run = (rpc: RpcClient, p = plan()) => assertStakeSimulation(rpc, "AA==", p);

  it("passes a stake that costs the SOL staked plus fees and the new JitoSOL account's rent", async () => {
    const { rpc, calls } = fakeRpc([wallet(BEFORE), null, null], [wallet(BEFORE - STAKE_IN - FEE - 1_000n - RENT), closed, token(GUARANTEED)]);
    await expect(run(rpc)).resolves.toBeUndefined();
    expect(calls[0]).toMatchObject({ sigVerify: false, replaceRecentBlockhash: true, minContextSlot: 42n, accounts: { addresses: [w.authority, w.wrappedSolAccount, w.tokenAccount] } });
  });

  it("refuses a stake that takes even one lamport more", async () => {
    const { rpc } = fakeRpc([wallet(BEFORE), null, null], [wallet(BEFORE - STAKE_IN - FEE - 1_000n - RENT - 1n), closed, token(GUARANTEED)]);
    await expect(run(rpc)).rejects.toThrow(/more SOL/);
  });

  it("does not allow JitoSOL rent when the account already existed", async () => {
    const { rpc } = fakeRpc([wallet(BEFORE), null, token(5n)], [wallet(BEFORE - STAKE_IN - FEE - 1_000n - RENT), closed, token(5n + GUARANTEED)]);
    await expect(run(rpc)).rejects.toThrow(/more SOL/);
    const { rpc: ok } = fakeRpc([wallet(BEFORE), null, token(5n)], [wallet(BEFORE - STAKE_IN - FEE - 1_000n), closed, token(5n + GUARANTEED)]);
    await expect(run(ok)).resolves.toBeUndefined();
  });

  it("allows at most one account's rent for a new JitoSOL account, however much it holds", async () => {
    const { rpc } = fakeRpc([wallet(BEFORE), null, null], [wallet(BEFORE - STAKE_IN - FEE - 1_000n - RENT - 100n), closed, token(GUARANTEED, RENT + 100n)]);
    await expect(run(rpc)).rejects.toThrow(/more SOL/);
  });

  it("counts wrapped SOL as the user's SOL, so wrapping and unwrapping cancel out", async () => {
    const { rpc } = fakeRpc([wallet(BEFORE), token(0n, RENT + 7n), token(0n)], [wallet(BEFORE + RENT + 7n - STAKE_IN - FEE - 1_000n), closed, token(GUARANTEED)]);
    await expect(run(rpc)).resolves.toBeUndefined();
    const { rpc: kept } = fakeRpc([wallet(BEFORE), null, token(0n)], [wallet(BEFORE - RENT - STAKE_IN - FEE - 1_000n), token(0n), token(GUARANTEED)]);
    await expect(run(kept)).resolves.toBeUndefined();
  });

  it("refuses a stake that gives back less JitoSOL than the swap guarantees", async () => {
    const { rpc } = fakeRpc([wallet(BEFORE), null, null], [wallet(BEFORE - STAKE_IN - FEE), closed, token(GUARANTEED - 1n)]);
    await expect(run(rpc)).rejects.toThrow(/less of the token/);
  });

  it("refuses a transaction that fails in simulation or reports no wallet", async () => {
    const { rpc } = fakeRpc([wallet(BEFORE), null, null], [wallet(BEFORE), null, null], { InstructionError: [3, { Custom: 6001 }] });
    await expect(run(rpc)).rejects.toBeInstanceOf(StakeRejected);
    const { rpc: silent } = fakeRpc([wallet(BEFORE), null, null], null);
    await expect(run(silent)).rejects.toThrow(/did not report/);
  });

  it("refuses closing the user's JitoSOL account, reported as null or as an empty account", async () => {
    for (const gone of [null, closed]) {
      const { rpc } = fakeRpc([wallet(BEFORE), null, token(0n)], [wallet(BEFORE - STAKE_IN - FEE), null, gone]);
      await expect(run(rpc)).rejects.toThrow(/closes/);
    }
  });

  it("refuses changing who controls either token account", async () => {
    const { rpc } = fakeRpc([wallet(BEFORE), null, token(0n)], [wallet(BEFORE - STAKE_IN - FEE), null, token(GUARANTEED, RENT, w.stranger)]);
    await expect(run(rpc)).rejects.toThrow(/controls/);
    const { rpc: wsol } = fakeRpc([wallet(BEFORE), token(0n), token(0n)], [wallet(BEFORE - STAKE_IN - FEE - RENT), token(0n, RENT, w.stranger), token(GUARANTEED)]);
    await expect(run(wsol)).rejects.toThrow(/controls/);
  });

  it("refuses a JitoSOL account that is not a token account of the user's", async () => {
    const { rpc } = fakeRpc([wallet(BEFORE), null, token(0n, RENT, undefined, w.stranger)], [wallet(BEFORE - STAKE_IN - FEE), null, token(GUARANTEED, RENT, undefined, w.stranger)]);
    await expect(run(rpc)).rejects.toThrow(/not the user's/);
    const notToken: Raw = { lamports: RENT, owner: SYSTEM, data: [Buffer.alloc(165).toString("base64"), "base64"] };
    const { rpc: odd } = fakeRpc([wallet(BEFORE), null, notToken], [wallet(BEFORE - STAKE_IN - FEE), null, notToken]);
    await expect(run(odd)).rejects.toThrow(/not readable/);
  });

  it("passes an unstake that brings back the guaranteed SOL less fees", async () => {
    const after = BEFORE + 64_000_000n - FEE - 1_000n;
    const { rpc } = fakeRpc([wallet(BEFORE), null, token(80_000_000n)], [wallet(after), closed, token(30_000_000n)]);
    await expect(run(rpc, unstakePlan())).resolves.toBeUndefined();
  });

  it("refuses an unstake that takes more JitoSOL than asked or brings back too little SOL", async () => {
    const { rpc } = fakeRpc([wallet(BEFORE), null, token(80_000_000n)], [wallet(BEFORE + 64_000_000n), closed, token(30_000_000n - 1n)]);
    await expect(run(rpc, unstakePlan())).rejects.toThrow(/more of the token/);
    const { rpc: short } = fakeRpc([wallet(BEFORE), null, token(80_000_000n)], [wallet(BEFORE + 64_000_000n - FEE - 1_000n - 1n), closed, token(30_000_000n)]);
    await expect(run(short, unstakePlan())).rejects.toThrow(/less SOL/);
    // An unstake never creates a JitoSOL account, so it gets no rent allowance for one.
    const { rpc: rented } = fakeRpc([wallet(BEFORE), null, token(80_000_000n)], [wallet(BEFORE + 64_000_000n - FEE - 1_000n - RENT), closed, token(30_000_000n)]);
    await expect(run(rented, unstakePlan())).rejects.toThrow(/less SOL/);
  });

  it("refuses an unstake that leaves the SOL wrapped only if the total falls short", async () => {
    const { rpc } = fakeRpc([wallet(BEFORE), null, token(80_000_000n)], [wallet(BEFORE - RENT - FEE - 1_000n), token(64_000_000n, RENT + 64_000_000n), token(30_000_000n)]);
    await expect(run(rpc, unstakePlan())).resolves.toBeUndefined();
  });
});

describe("stakeAccounts", () => {
  it("derives the user's own token accounts", async () => {
    const accounts = await stakeAccounts(fixture.user, JITOSOL_MINT);
    const swap = fixture.response.swapInstruction.accounts;
    expect(swap[2].pubkey).toBe(accounts.wrappedSolAccount);
    expect(swap[3].pubkey).toBe(accounts.tokenAccount);
    expect(accounts.authority).toBe(fixture.user as Address);
  });
});
