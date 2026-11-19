import { marginRetainedBps } from "@ellipsis-labs/rise";
import { describe, expect, it } from "vitest";
import {
  collateralWeightForBalance,
  leverageForSize,
  resolveMarketForPosition,
  validateMarketParams,
  type CollateralCurve,
  type LeverageTier,
} from "./market";
import { SOL_MARKET, sol } from "./test-market";

const tiers: LeverageTier[] = [
  { upperBoundBaseLots: 1_000n, maxLeverage: 25n },
  { upperBoundBaseLots: 2_000n, maxLeverage: 10n },
  { upperBoundBaseLots: 3_000n, maxLeverage: 10n },
];

describe("leverageForSize", () => {
  it("uses the first tier at or below its bound", () => {
    expect(leverageForSize(tiers, 0n)).toBe(25n);
    expect(leverageForSize(tiers, 1_000n)).toBe(25n);
  });

  it("interpolates between tiers and truncates like Phoenix", () => {
    expect(leverageForSize(tiers, 1_500n)).toBe(17n);
    expect(leverageForSize(tiers, 1_001n)).toBe(24n);
    expect(leverageForSize(tiers, 2_000n)).toBe(10n);
  });

  it("holds a flat tier and drops to 1x past the last tier", () => {
    expect(leverageForSize(tiers, 2_500n)).toBe(10n);
    expect(leverageForSize(tiers, 3_001n)).toBe(1n);
    expect(leverageForSize([], 1n)).toBe(1n);
  });
});

describe("collateralWeightForBalance", () => {
  const curve: CollateralCurve = { minDiscountBps: 500n, maxDiscountBps: 5_000n, maxGlobalLamports: sol(1_000) };

  it("retains the most at zero and the least at the global cap", () => {
    expect(collateralWeightForBalance(curve, 0n)).toBe(9_500n);
    expect(collateralWeightForBalance(curve, sol(1_000))).toBe(5_000n);
    expect(collateralWeightForBalance(curve, sol(5_000))).toBe(5_000n);
  });

  it("slides linearly and rounds in the trader's favour by at most 1 bps", () => {
    expect(collateralWeightForBalance(curve, sol(500))).toBe(7_250n);
    expect(collateralWeightForBalance(curve, 1n)).toBe(9_500n);
  });

  it("matches today's flat SOL curve", () => {
    const flat: CollateralCurve = { minDiscountBps: 2_000n, maxDiscountBps: 2_000n, maxGlobalLamports: sol(50_000) };
    expect(collateralWeightForBalance(flat, sol(5))).toBe(8_000n);
  });

  it("agrees with Phoenix's own SDK across the whole curve", () => {
    const sdkParams = { minMarginDiscountBps: 500, maxMarginDiscountBps: 5_000, maxGlobalBalance: sol(1_000) };
    for (const lamports of [0n, 1n, 7n, sol(0.01), sol(1), sol(333.333), sol(999.999), sol(1_000), sol(2_000)]) {
      expect(collateralWeightForBalance(curve, lamports)).toBe(
        marginRetainedBps(sdkParams as Parameters<typeof marginRetainedBps>[0], lamports),
      );
    }
  });

  it("rejects an invalid curve", () => {
    expect(() => collateralWeightForBalance({ ...curve, maxGlobalLamports: 0n }, 1n)).toThrow(RangeError);
    expect(() => collateralWeightForBalance({ ...curve, minDiscountBps: 6_000n }, 1n)).toThrow(RangeError);
  });
});

describe("resolveMarketForPosition", () => {
  it("fills leverage and collateral weight from the position", () => {
    const curve: CollateralCurve = { minDiscountBps: 500n, maxDiscountBps: 5_000n, maxGlobalLamports: sol(1_000) };
    const resolved = resolveMarketForPosition(SOL_MARKET, tiers, curve, sol(500), sol(15));
    expect(resolved.maxLeverage).toBe(17n);
    expect(resolved.collateralWeightBps).toBe(7_250n);
  });
});

describe("validateMarketParams", () => {
  it("rejects slippage of 100% or more", () => {
    expect(() => validateMarketParams({ ...SOL_MARKET, slippageBps: 10_000n })).toThrow(RangeError);
  });
});
