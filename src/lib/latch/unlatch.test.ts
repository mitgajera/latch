import { describe, expect, it } from "vitest";
import { quoteLatch } from "./quote";
import type { Position } from "./risk";
import { ROOM, SOL_MARKET, sol, usd } from "./test-market";
import { planWithdraw, quoteUnlatch } from "./unlatch";

function openPosition(amount: number, entry: number): Position {
  const quote = quoteLatch({ lamports: sol(amount), priceMicroUsd: usd(entry), collateralHeadroomLamports: ROOM }, SOL_MARKET);
  return {
    collateralLamports: quote.depositLamports,
    shortLamports: quote.hedgedLamports,
    entryPriceMicroUsd: usd(entry),
    usdcBalanceMicroUsd: -quote.feeMicroUsd,
  };
}

const valueAt = (lamports: bigint, usdc: bigint, price: bigint) =>
  (lamports * price) / 1_000_000_000n + usdc;

describe("quoteUnlatch", () => {
  it("returns all SOL plus USDC profit when price fell", () => {
    const position = openPosition(5, 73);
    const quote = quoteUnlatch(position, usd(60), 0n, SOL_MARKET);
    expect(quote.pnlMicroUsd).toBe(usd(65));
    expect(quote.lamportsSold).toBe(0n);
    expect(quote.solReturnedLamports).toBe(sol(5));
    expect(quote.usdcReturnedMicroUsd).toBe(quote.netUsdcMicroUsd);
    expect(quote.shortfallMicroUsd).toBe(0n);
  });

  it("sells some SOL to settle the loss when price rose", () => {
    const position = openPosition(5, 73);
    const quote = quoteUnlatch(position, usd(100), 0n, SOL_MARKET);
    expect(quote.pnlMicroUsd).toBe(-usd(135));
    expect(quote.lamportsSold).toBeGreaterThan(sol(1.35));
    expect(quote.solReturnedLamports).toBe(sol(5) - quote.lamportsSold);
    expect(quote.shortfallMicroUsd).toBe(0n);
  });

  it("returns the locked value minus fees and, after a rise, the conversion discount", () => {
    const position = openPosition(5, 73);
    const openFee = -position.usdcBalanceMicroUsd;
    for (const exit of [20, 60, 73, 100, 250]) {
      const price = usd(exit);
      const quote = quoteUnlatch(position, price, 0n, SOL_MARKET);
      const value = valueAt(quote.solReturnedLamports, quote.usdcReturnedMicroUsd, price);
      const debt = quote.netUsdcMicroUsd < 0n ? -quote.netUsdcMicroUsd : 0n;
      const d = SOL_MARKET.conversionDiscountBps;
      const conversionCost = (debt * d) / (10_000n - d);
      const expected = usd(365) - openFee - quote.feeMicroUsd - conversionCost;
      const drift = value > expected ? value - expected : expected - value;
      expect(drift).toBeLessThanOrEqual(2_000n);
      expect(value).toBeLessThan(usd(365));
    }
  });

  it("shows the conversion cost growing with the size of the rise", () => {
    const position = openPosition(5, 73);
    const valueAfter = (exit: number) => {
      const quote = quoteUnlatch(position, usd(exit), 0n, SOL_MARKET);
      return valueAt(quote.solReturnedLamports, quote.usdcReturnedMicroUsd, usd(exit));
    };
    expect(valueAfter(100)).toBeGreaterThan(valueAfter(250));
  });

  it("adds funding received and subtracts funding paid", () => {
    const position = openPosition(5, 73);
    const base = quoteUnlatch(position, usd(73), 0n, SOL_MARKET);
    const earned = quoteUnlatch(position, usd(73), usd(2), SOL_MARKET);
    const paid = quoteUnlatch(position, usd(73), -usd(2), SOL_MARKET);
    expect(earned.netUsdcMicroUsd - base.netUsdcMicroUsd).toBe(usd(2));
    expect(base.netUsdcMicroUsd - paid.netUsdcMicroUsd).toBe(usd(2));
  });

  it("prices the close at the worst fill the slippage limit allows", () => {
    const position = openPosition(5, 73);
    const quote = quoteUnlatch(position, usd(73), 0n, { ...SOL_MARKET, slippageBps: 50n });
    expect(quote.worstPriceMicroUsd).toBe(73_365_000n);
    expect(quote.pnlMicroUsd).toBe(-1_825_000n);
  });

  it("rounds the SOL sold up so the debt is always covered", () => {
    const position: Position = {
      collateralLamports: sol(1),
      shortLamports: 0n,
      entryPriceMicroUsd: usd(73),
      usdcBalanceMicroUsd: -1n,
    };
    const quote = quoteUnlatch(position, usd(73), 0n, SOL_MARKET);
    expect(quote.lamportsSold).toBe(14n);
    expect(quote.shortfallMicroUsd).toBe(0n);
  });

  describe("planWithdraw", () => {
    it("releases everything when there is no debt", () => {
      const position = openPosition(5, 73);
      const quote = quoteUnlatch(position, usd(50), usd(10), SOL_MARKET);
      expect(quote.netUsdcMicroUsd).toBeGreaterThanOrEqual(0n);
      expect(planWithdraw(quote, sol(5), usd(50), SOL_MARKET, 1_000n)).toEqual({
        withdrawNowLamports: sol(5),
        reserveLamports: 0n,
      });
    });

    it("keeps back a reserve after a flat round trip, matching the kit", () => {
      const position = openPosition(5, 73);
      const quote = quoteUnlatch(position, usd(73), 0n, { ...SOL_MARKET, slippageBps: 50n });
      const plan = planWithdraw(quote, sol(5), usd(73), SOL_MARKET, 0n);
      expect(plan.reserveLamports).toBeGreaterThan(0n);
      expect(plan.reserveLamports).toBeLessThan(sol(0.1));
      expect(plan.withdrawNowLamports + plan.reserveLamports).toBe(sol(5));
    });

    it("leaves the remaining SOL worth at least the debt at the collateral weight, plus the buffer", () => {
      const position = openPosition(5, 73);
      const price = usd(102.2);
      const quote = quoteUnlatch(position, price, 0n, SOL_MARKET);
      const debt = -quote.netUsdcMicroUsd;
      const plan = planWithdraw(quote, sol(5), price, SOL_MARKET, 1_000n);
      const weighted = (plan.reserveLamports * price * SOL_MARKET.collateralWeightBps) / (1_000_000_000n * 10_000n);
      expect(weighted).toBeGreaterThanOrEqual((debt * 11_000n) / 10_000n);
      expect(plan.withdrawNowLamports).toBeGreaterThan(0n);
    });

    it("holds everything back when the debt cannot be covered", () => {
      const position: Position = { ...openPosition(1, 73), usdcBalanceMicroUsd: -usd(1_000) };
      const quote = quoteUnlatch(position, usd(73), 0n, SOL_MARKET);
      expect(planWithdraw(quote, sol(1), usd(73), SOL_MARKET, 1_000n)).toEqual({
        withdrawNowLamports: 0n,
        reserveLamports: sol(1),
      });
    });

    it("rejects bad input", () => {
      const quote = quoteUnlatch(openPosition(1, 73), usd(73), 0n, SOL_MARKET);
      expect(() => planWithdraw(quote, sol(1), 0n, SOL_MARKET, 0n)).toThrow(RangeError);
      expect(() => planWithdraw(quote, sol(1), usd(73), SOL_MARKET, -1n)).toThrow(RangeError);
      expect(() => planWithdraw(quote, -1n, usd(73), SOL_MARKET, 0n)).toThrow(RangeError);
    });
  });

  it("rounds a fractional loss against the user", () => {
    const position: Position = {
      collateralLamports: 1n,
      shortLamports: 1n,
      entryPriceMicroUsd: 1n,
      usdcBalanceMicroUsd: 0n,
    };
    expect(quoteUnlatch(position, 2n, 0n, SOL_MARKET).pnlMicroUsd).toBe(-1n);
  });

  it("reports a shortfall instead of returning negative SOL", () => {
    const position: Position = { ...openPosition(1, 73), usdcBalanceMicroUsd: -usd(1_000) };
    const quote = quoteUnlatch(position, usd(73), 0n, SOL_MARKET);
    expect(quote.solReturnedLamports).toBe(0n);
    expect(quote.shortfallMicroUsd).toBeGreaterThan(0n);
  });

  it("rejects bad input", () => {
    const position = openPosition(1, 73);
    expect(() => quoteUnlatch(position, 0n, 0n, SOL_MARKET)).toThrow(RangeError);
    expect(() =>
      quoteUnlatch({ ...position, shortLamports: -1n }, usd(73), 0n, SOL_MARKET),
    ).toThrow(RangeError);
    expect(() =>
      quoteUnlatch(position, usd(73), 0n, { ...SOL_MARKET, conversionDiscountBps: 10_000n }),
    ).toThrow(RangeError);
  });
});
