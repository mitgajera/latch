import { address, getAddressEncoder } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { JITOSOL_MINT, MAX_POOL_GAP_BPS, STAKE_POOL_PROGRAM, decodePoolRate, jitoToLamports, lamportsToJito, minAcceptableOut } from "./pool";

const TOTAL = 10_074_039_352_963_201n;
const SUPPLY = 7_661_983_664_907_052n;

function poolData({ type = 1, mint = JITOSOL_MINT, total = TOTAL, supply = SUPPLY, length = 611 } = {}): string {
  const data = new Uint8Array(length);
  data[0] = type;
  if (length >= 194) data.set(getAddressEncoder().encode(address(mint)), 162);
  if (length >= 274) {
    const view = new DataView(data.buffer);
    view.setBigUint64(258, total, true);
    view.setBigUint64(266, supply, true);
  }
  return Buffer.from(data).toString("base64");
}

describe("decodePoolRate", () => {
  it("reads total lamports and supply from Jito's pool", () => {
    expect(decodePoolRate(STAKE_POOL_PROGRAM, poolData())).toEqual({ totalLamports: TOTAL, poolTokenSupply: SUPPLY });
  });

  it("refuses an account owned by another program, of another type, for another mint, or too short", () => {
    expect(() => decodePoolRate("11111111111111111111111111111111", poolData())).toThrow(/owner/);
    expect(() => decodePoolRate(STAKE_POOL_PROGRAM, poolData({ type: 2 }))).toThrow(/not readable/);
    expect(() => decodePoolRate(STAKE_POOL_PROGRAM, poolData({ mint: "So11111111111111111111111111111111111111112" }))).toThrow(/not Jito/);
    expect(() => decodePoolRate(STAKE_POOL_PROGRAM, poolData({ length: 200 }))).toThrow(/not readable/);
  });

  it("refuses a pool with no supply or worth less than a SOL per token", () => {
    expect(() => decodePoolRate(STAKE_POOL_PROGRAM, poolData({ supply: 0n }))).toThrow(/not usable/);
    expect(() => decodePoolRate(STAKE_POOL_PROGRAM, poolData({ total: SUPPLY - 1n }))).toThrow(/not usable/);
  });
});

describe("conversions", () => {
  const rate = { totalLamports: TOTAL, poolTokenSupply: SUPPLY };

  it("converts both ways at the pool's rate, rounding down", () => {
    expect(jitoToLamports(1_000_000_000n, rate)).toBe((1_000_000_000n * TOTAL) / SUPPLY);
    expect(lamportsToJito(jitoToLamports(123_456_789n, rate), rate)).toBeLessThanOrEqual(123_456_789n);
    expect(lamportsToJito(jitoToLamports(123_456_789n, rate), rate)).toBeGreaterThanOrEqual(123_456_787n);
  });

  it("asks at least the pool's value less the market gap and the slippage", () => {
    const stake = minAcceptableOut("stake", 100_000_000n, rate, 50n);
    expect(stake).toBe((lamportsToJito(100_000_000n, rate) * (10_000n - MAX_POOL_GAP_BPS - 50n)) / 10_000n);
    const unstake = minAcceptableOut("unstake", 100_000_000n, rate, 50n);
    expect(unstake).toBe((jitoToLamports(100_000_000n, rate) * (10_000n - MAX_POOL_GAP_BPS - 50n)) / 10_000n);
    // A real quote seen on mainnet (0.1 SOL for 0.076145 JitoSOL, 0.5% slippage) clears it.
    expect((76_145_073n * 9_950n) / 10_000n).toBeGreaterThanOrEqual(stake);
    expect(() => minAcceptableOut("stake", 1n, rate, 9_900n)).toThrow(RangeError);
  });
});
