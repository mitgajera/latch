import { address, getAddressEncoder } from "@solana/kit";
import { describe, expect, it } from "vitest";
import chain from "./fixtures/rate-accounts.json";
import { MAX_POOL_GAP_BPS, decodeRate, lamportsToTokens, minAcceptableOut, tokensToLamports, type RawAccount } from "./pool";
import { INFINITY_PROGRAM, MARINADE_PROGRAM, SANCTUM_SINGLE_POOL_PROGRAM, SPL_STAKE_POOL_PROGRAM, STAKE_TOKENS, rateAccounts, stakeToken } from "./tokens";

const TOTAL = 10_074_039_352_963_201n;
const SUPPLY = 7_661_983_664_907_052n;
const jito = stakeToken("jitosol");
const hsol = stakeToken("hsol");
const msol = stakeToken("msol");
const inf = stakeToken("inf");

function splPool({ type = 1, mint = jito.mint, total = TOTAL, supply = SUPPLY, length = 611 } = {}): string {
  const data = new Uint8Array(length);
  data[0] = type;
  if (length >= 194) data.set(getAddressEncoder().encode(address(mint)), 162);
  if (length >= 258) data.set(getAddressEncoder().encode(address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")), 226);
  if (length >= 274) {
    const view = new DataView(data.buffer);
    view.setBigUint64(258, total, true);
    view.setBigUint64(266, supply, true);
  }
  return Buffer.from(data).toString("base64");
}

// Real accounts read from mainnet at the fixture's slot.
const real = (key: keyof Omit<typeof chain, "slot">): RawAccount => ({ owner: chain[key].owner, data: chain[key].data });
const patch = (account: RawAccount, at: number, bytes: number[]): RawAccount => {
  const data = Buffer.from(account.data, "base64");
  bytes.forEach((byte, i) => (data[at + i] = byte));
  return { owner: account.owner, data: data.toString("base64") };
};

describe("token list", () => {
  it("names six tokens with distinct mints and rate accounts", () => {
    expect(STAKE_TOKENS.map((token) => token.symbol)).toEqual(["JitoSOL", "hSOL", "mSOL", "JupSOL", "INF", "bSOL"]);
    expect(new Set(STAKE_TOKENS.map((token) => token.mint)).size).toBe(6);
    expect(new Set(STAKE_TOKENS.flatMap(rateAccounts)).size).toBe(7);
    expect(rateAccounts(inf)).toEqual([chain.infinityPool.address, inf.mint]);
    expect(rateAccounts(msol)).toEqual([chain.marinadeState.address]);
    expect(rateAccounts(hsol)).toEqual([chain.hsolPool.address]);
  });
});

describe("SPL stake pools", () => {
  it("reads total lamports and supply from Jito's pool", () => {
    expect(decodeRate(jito, [{ owner: SPL_STAKE_POOL_PROGRAM, data: splPool() }])).toEqual({ totalLamports: TOTAL, poolTokenSupply: SUPPLY });
  });

  it("reads a real Sanctum pool, held to Sanctum's own program", () => {
    const rate = decodeRate(hsol, [real("hsolPool")]);
    expect(chain.hsolPool.owner).toBe(SANCTUM_SINGLE_POOL_PROGRAM);
    expect(Number(rate.totalLamports) / Number(rate.poolTokenSupply)).toBeCloseTo(1.2, 1);
    expect(() => decodeRate(hsol, [{ ...real("hsolPool"), owner: SPL_STAKE_POOL_PROGRAM }])).toThrow(/owner/);
  });

  it("refuses an account owned by another program, of another type, for another mint, too short, or missing", () => {
    const read = (over: Partial<Parameters<typeof splPool>[0]>, owner = SPL_STAKE_POOL_PROGRAM) => () => decodeRate(jito, [{ owner, data: splPool(over) }]);
    expect(read({}, "11111111111111111111111111111111")).toThrow(/owner/);
    expect(read({ type: 2 })).toThrow(/not readable/);
    expect(read({ mint: "So11111111111111111111111111111111111111112" })).toThrow(/not JitoSOL's/);
    expect(read({ length: 200 })).toThrow(/not readable/);
    expect(() => decodeRate(hsol, [patch(real("hsolPool"), 226, [0])])).toThrow(/another token program/);
    expect(() => decodeRate(jito, [null])).toThrow(/could not be read/);
    // Another token's pool, even one owned by the right program, is refused.
    expect(() => decodeRate(stakeToken("bsol"), [{ owner: SPL_STAKE_POOL_PROGRAM, data: splPool() }])).toThrow(/not bSOL's/);
  });

  it("refuses a pool with no supply or worth less than a SOL per token", () => {
    expect(() => decodeRate(jito, [{ owner: SPL_STAKE_POOL_PROGRAM, data: splPool({ supply: 0n }) }])).toThrow(/not usable/);
    expect(() => decodeRate(jito, [{ owner: SPL_STAKE_POOL_PROGRAM, data: splPool({ total: SUPPLY - 1n }) }])).toThrow(/not usable/);
  });
});

describe("Marinade", () => {
  it("reads the real mSOL price as SOL per mSOL in 32.32 fixed point", () => {
    const rate = decodeRate(msol, [real("marinadeState")]);
    expect(rate.poolTokenSupply).toBe(1n << 32n);
    expect(Number(rate.totalLamports) / 2 ** 32).toBeCloseTo(1.4224, 3);
  });

  it("refuses another owner, another account type, another mint, or a short account", () => {
    expect(() => decodeRate(msol, [{ ...real("marinadeState"), owner: SPL_STAKE_POOL_PROGRAM }])).toThrow(/owner/);
    expect(() => decodeRate(msol, [patch(real("marinadeState"), 0, [0])])).toThrow(/not readable/);
    expect(() => decodeRate(msol, [patch(real("marinadeState"), 8, [0, 0, 0])])).toThrow(/not mSOL's/);
    expect(() => decodeRate(msol, [{ owner: MARINADE_PROGRAM, data: Buffer.from(real("marinadeState").data, "base64").subarray(0, 300).toString("base64") }])).toThrow(/not readable/);
    // A price under one SOL per mSOL is not believable.
    expect(() => decodeRate(msol, [patch(real("marinadeState"), 512, [0, 0, 0, 0, 0, 0, 0, 0])])).toThrow(/not usable/);
  });
});

describe("Infinity", () => {
  it("reads the real basket value over the real INF supply", () => {
    const rate = decodeRate(inf, [real("infinityPool"), real("infMint")]);
    expect(Number(rate.totalLamports) / Number(rate.poolTokenSupply)).toBeCloseTo(1.468, 2);
  });

  it("refuses the pool while disabled or rebalancing", () => {
    expect(() => decodeRate(inf, [patch(real("infinityPool"), 13, [1]), real("infMint")])).toThrow(/not taking swaps/);
    expect(() => decodeRate(inf, [patch(real("infinityPool"), 14, [1]), real("infMint")])).toThrow(/not taking swaps/);
  });

  it("refuses another owner, another mint, a missing or foreign mint account", () => {
    expect(() => decodeRate(inf, [{ ...real("infinityPool"), owner: MARINADE_PROGRAM }, real("infMint")])).toThrow(/owner/);
    expect(() => decodeRate(inf, [patch(real("infinityPool"), 144, [0]), real("infMint")])).toThrow(/not INF's/);
    expect(() => decodeRate(inf, [real("infinityPool"), null])).toThrow(/INF mint could not be read/);
    expect(() => decodeRate(inf, [real("infinityPool"), { ...real("infMint"), owner: INFINITY_PROGRAM }])).toThrow(/INF mint has an unexpected owner/);
    expect(() => decodeRate(inf, [real("infinityPool"), real("hsolPool")])).toThrow(/owner|not readable/);
  });
});

describe("conversions", () => {
  const rate = { totalLamports: TOTAL, poolTokenSupply: SUPPLY };

  it("converts both ways at the rate, rounding down", () => {
    expect(tokensToLamports(1_000_000_000n, rate)).toBe((1_000_000_000n * TOTAL) / SUPPLY);
    expect(lamportsToTokens(tokensToLamports(123_456_789n, rate), rate)).toBeLessThanOrEqual(123_456_789n);
    expect(lamportsToTokens(tokensToLamports(123_456_789n, rate), rate)).toBeGreaterThanOrEqual(123_456_787n);
  });

  it("asks at least the token's value less the market gap and the slippage", () => {
    const stake = minAcceptableOut("stake", 100_000_000n, rate, 50n);
    expect(stake).toBe((lamportsToTokens(100_000_000n, rate) * (10_000n - MAX_POOL_GAP_BPS - 50n)) / 10_000n);
    const unstake = minAcceptableOut("unstake", 100_000_000n, rate, 50n);
    expect(unstake).toBe((tokensToLamports(100_000_000n, rate) * (10_000n - MAX_POOL_GAP_BPS - 50n)) / 10_000n);
    // A real quote seen on mainnet (0.1 SOL for 0.076145 JitoSOL, 0.5% slippage) clears it.
    expect((76_145_073n * 9_950n) / 10_000n).toBeGreaterThanOrEqual(stake);
    expect(() => minAcceptableOut("stake", 1n, rate, 9_900n)).toThrow(RangeError);
  });

  it("lets real mainnet quotes for mSOL and INF through against their on-chain rates", () => {
    // 1 mSOL quoted at 1.419532053 SOL and 1 INF at 1.465444981 SOL on the same day as the fixture.
    const msolFloor = minAcceptableOut("unstake", 1_000_000_000n, decodeRate(msol, [real("marinadeState")]), 50n);
    expect((1_419_532_053n * 9_950n) / 10_000n).toBeGreaterThanOrEqual(msolFloor);
    const infFloor = minAcceptableOut("unstake", 1_000_000_000n, decodeRate(inf, [real("infinityPool"), real("infMint")]), 50n);
    expect((1_465_444_981n * 9_950n) / 10_000n).toBeGreaterThanOrEqual(infFloor);
  });
});
