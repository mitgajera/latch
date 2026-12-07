import { describe, expect, it } from "vitest";
import { collateralWeightForBalance, type CollateralCurve, type MarketParams } from "./market";
import { quoteLatch } from "./quote";
import { liquidationPriceMicroUsd, type Position } from "./risk";
import { ROOM, SOL_MARKET, sol, usd } from "./test-market";
import { PARTIAL_SHARES_BPS, planPartialUnlatch } from "./unlatch";

const LOT = SOL_MARKET.baseLotLamports;
const fixed = () => SOL_MARKET;
const at = (price: bigint) => ({ markMicroUsd: price, indexMicroUsd: price });

function openPosition(amount: number, entry: number): Position {
  const quote = quoteLatch({ lamports: sol(amount), priceMicroUsd: usd(entry), collateralHeadroomLamports: ROOM }, SOL_MARKET);
  return {
    collateralLamports: quote.depositLamports,
    shortLamports: quote.hedgedLamports,
    entryPriceMicroUsd: usd(entry),
    usdcBalanceMicroUsd: -quote.feeMicroUsd,
  };
}

describe("planPartialUnlatch", () => {
  it("closes the chosen share in whole lots and frees close to that share of the SOL when the price is flat", () => {
    const position = openPosition(5, 73);
    for (const share of PARTIAL_SHARES_BPS) {
      const plan = planPartialUnlatch(position, LOT, share, at(usd(73)), 0n, fixed)!;
      expect(plan.closeLamports % LOT).toBe(0n);
      expect(plan.closeBaseLots).toBe((position.shortLamports / LOT) * share / 10_000n);
      const proportional = (position.collateralLamports * plan.closeBaseLots) / (position.shortLamports / LOT);
      expect(plan.withdrawLamports).toBeLessThanOrEqual(proportional);
      // Only the close fee is kept back at a flat price: well under 1% of the share.
      expect(plan.withdrawLamports).toBeGreaterThan((proportional * 99n) / 100n);
    }
  });

  it("never leaves the rest liquidating sooner than the whole latch does now, and frees the most it can", () => {
    const position = openPosition(5, 73);
    const before = liquidationPriceMicroUsd(position, SOL_MARKET)!;
    for (const exit of [40, 73, 90, 120]) {
      for (const share of PARTIAL_SHARES_BPS) {
        const plan = planPartialUnlatch(position, LOT, share, at(usd(exit)), 0n, fixed);
        if (!plan) continue;
        expect(liquidationPriceMicroUsd(plan.remaining, SOL_MARKET)!).toBeGreaterThanOrEqual(before);
        // With no buffer, one lamport more fails the check made with twice the fee.
        const more = {
          ...plan.remaining,
          collateralLamports: plan.remaining.collateralLamports - 1n,
          usdcBalanceMicroUsd: plan.remaining.usdcBalanceMicroUsd - plan.feeMicroUsd,
        };
        const proportional = (position.collateralLamports * plan.closeBaseLots) / (position.shortLamports / LOT);
        if (plan.withdrawLamports < proportional) expect(liquidationPriceMicroUsd(more, SOL_MARKET)!).toBeLessThan(before);
      }
    }
  });

  it("keeps more SOL behind after a rise, since the closed part's loss stays in the account", () => {
    const position = openPosition(5, 73);
    const flat = planPartialUnlatch(position, LOT, 5_000n, at(usd(73)), 0n, fixed)!;
    const risen = planPartialUnlatch(position, LOT, 5_000n, at(usd(100)), 0n, fixed)!;
    expect(risen.pnlMicroUsd).toBeLessThan(0n);
    expect(risen.withdrawLamports).toBeLessThan(flat.withdrawLamports);
    expect(risen.remaining.usdcBalanceMicroUsd).toBe(position.usdcBalanceMicroUsd + risen.pnlMicroUsd - risen.feeMicroUsd);
  });

  it("prices the close at the worst fill the slippage allows", () => {
    const position = openPosition(5, 73);
    const plan = planPartialUnlatch(position, LOT, 5_000n, at(usd(73)), 0n, () => ({ ...SOL_MARKET, slippageBps: 50n }))!;
    expect(plan.worstPriceMicroUsd).toBe(73_365_000n);
    expect(plan.pnlMicroUsd).toBeLessThan(0n);
  });

  it("holds the safety line when the market's terms depend on the account's size", () => {
    const curve: CollateralCurve = { minDiscountBps: 1_000n, maxDiscountBps: 4_000n, maxGlobalLamports: sol(20) };
    const marketFor = (collateral: bigint): MarketParams => ({ ...SOL_MARKET, collateralWeightBps: collateralWeightForBalance(curve, collateral) });
    const position = openPosition(5, 73);
    const before = liquidationPriceMicroUsd(position, marketFor(position.collateralLamports))!;
    const plan = planPartialUnlatch(position, LOT, 7_500n, at(usd(90)), 0n, marketFor)!;
    expect(liquidationPriceMicroUsd(plan.remaining, marketFor(plan.remaining.collateralLamports))!).toBeGreaterThanOrEqual(before);
  });

  it("gives null for a share that rounds to nothing or to everything, or that is out of range", () => {
    const tiny: Position = { collateralLamports: 3n * LOT, shortLamports: 3n * LOT, entryPriceMicroUsd: usd(73), usdcBalanceMicroUsd: 0n };
    expect(planPartialUnlatch(tiny, LOT, 2_500n, at(usd(73)), 0n, fixed)).toBeNull();
    const one: Position = { ...tiny, collateralLamports: LOT, shortLamports: LOT };
    expect(planPartialUnlatch(one, LOT, 7_500n, at(usd(73)), 0n, fixed)).toBeNull();
    const position = openPosition(5, 73);
    expect(planPartialUnlatch(position, LOT, 0n, at(usd(73)), 0n, fixed)).toBeNull();
    expect(planPartialUnlatch(position, LOT, 10_000n, at(usd(73)), 0n, fixed)).toBeNull();
    expect(planPartialUnlatch(position, LOT, -1n, at(usd(73)), 0n, fixed)).toBeNull();
  });

  it("gives null when the account is already so stretched that no SOL can leave safely", () => {
    // Deep in debt: almost all the SOL is needed to back what is left.
    const stretched: Position = { collateralLamports: sol(5), shortLamports: sol(5), entryPriceMicroUsd: usd(73), usdcBalanceMicroUsd: -usd(300) };
    expect(planPartialUnlatch(stretched, LOT, 2_500n, at(usd(140)), 0n, fixed)).toBeNull();
  });

  it("frees only what Phoenix's withdrawal margin test allows, and nothing from an account it could liquidate now", () => {
    const position = openPosition(5, 73);
    const market = SOL_MARKET;
    for (const exit of [60, 73, 100]) {
      const plan = planPartialUnlatch(position, LOT, 5_000n, at(usd(exit)), 0n, fixed);
      if (!plan) continue;
      const { collateralLamports: S, shortLamports: q, entryPriceMicroUsd: E, usdcBalanceMicroUsd: U } = plan.remaining;
      const P = plan.worstPriceMicroUsd;
      const equity = market.collateralWeightBps * S * P + q * (E - P) * 10_000n + U * 1_000_000_000n * 10_000n;
      expect(equity * market.maxLeverage).toBeGreaterThanOrEqual(q * P * 10_000n);
    }
    // A tight market (2x most) makes the margin test, not the liquidation price, the limit.
    const tight = () => ({ ...SOL_MARKET, maxLeverage: 2n });
    const loose = planPartialUnlatch(position, LOT, 5_000n, at(usd(73)), 0n, fixed)!;
    const held = planPartialUnlatch(position, LOT, 5_000n, at(usd(73)), 0n, tight);
    expect(held === null || held.withdrawLamports < loose.withdrawLamports).toBe(true);
    const underwater: Position = { collateralLamports: sol(1), shortLamports: sol(5), entryPriceMicroUsd: usd(73), usdcBalanceMicroUsd: -usd(400) };
    expect(liquidationPriceMicroUsd(underwater, SOL_MARKET)).toBe(0n);
    expect(planPartialUnlatch(underwater, LOT, 5_000n, at(usd(73)), 0n, fixed)).toBeNull();
  });

  it("keeps a buffer back, as the full unlatch does, so a dearer fill or fee cannot make the rest riskier", () => {
    const position = openPosition(5, 73);
    const before = liquidationPriceMicroUsd(position, SOL_MARKET)!;
    const none = planPartialUnlatch(position, LOT, 5_000n, at(usd(90)), 0n, fixed)!;
    const buffered = planPartialUnlatch(position, LOT, 5_000n, at(usd(90)), 2_000n, fixed)!;
    expect(buffered.withdrawLamports).toBeLessThan(none.withdrawLamports);
    // The SOL kept back for this part grows by at least the buffer.
    const cap = (position.collateralLamports * buffered.closeBaseLots) / (position.shortLamports / LOT);
    expect((cap - buffered.withdrawLamports) * 10_000n).toBeGreaterThanOrEqual((cap - none.withdrawLamports) * 12_000n);
    // Twice the fee and a fill at the price limit still leave the rest liquidating no sooner.
    const dearer = { ...buffered.remaining, usdcBalanceMicroUsd: buffered.remaining.usdcBalanceMicroUsd - buffered.feeMicroUsd };
    expect(liquidationPriceMicroUsd(dearer, SOL_MARKET)!).toBeGreaterThanOrEqual(before);
  });

  it("checks against the higher of the mark and index prices", () => {
    const position = openPosition(5, 73);
    const level = planPartialUnlatch(position, LOT, 5_000n, at(usd(90)), 2_000n, fixed)!;
    const indexAbove = planPartialUnlatch(position, LOT, 5_000n, { markMicroUsd: usd(90), indexMicroUsd: usd(95) }, 2_000n, fixed)!;
    expect(indexAbove.withdrawLamports).toBeLessThan(level.withdrawLamports);
    // The order's own price limit still follows the mark price.
    expect(indexAbove.worstPriceMicroUsd).toBe(level.worstPriceMicroUsd);
  });

  it("passes Phoenix's withdrawal margin test by the buffer at the higher price", () => {
    const position = openPosition(5, 73);
    const plan = planPartialUnlatch(position, LOT, 5_000n, { markMicroUsd: usd(90), indexMicroUsd: usd(92) }, 2_000n, fixed)!;
    const { collateralLamports: S, shortLamports: q, entryPriceMicroUsd: E, usdcBalanceMicroUsd: U } = plan.remaining;
    const P = usd(92);
    const equity = SOL_MARKET.collateralWeightBps * S * P + q * (E - P) * 10_000n + U * 1_000_000_000n * 10_000n;
    expect(equity * SOL_MARKET.maxLeverage * 10_000n).toBeGreaterThanOrEqual(q * P * 10_000n * 12_000n);
  });

  it("refuses bad input", () => {
    const position = openPosition(5, 73);
    expect(() => planPartialUnlatch(position, 0n, 5_000n, at(usd(73)), 0n, fixed)).toThrow(RangeError);
    expect(() => planPartialUnlatch(position, LOT, 5_000n, at(0n), 0n, fixed)).toThrow(RangeError);
    expect(() => planPartialUnlatch(position, LOT, 5_000n, { markMicroUsd: usd(73), indexMicroUsd: 0n }, 0n, fixed)).toThrow(RangeError);
    expect(() => planPartialUnlatch(position, LOT, 5_000n, at(usd(73)), -1n, fixed)).toThrow(RangeError);
  });
});
