import { describe, expect, it } from "vitest";
import { quoteLatch } from "./quote";
import { ROOM, SOL_MARKET, sol, usd } from "./test-market";

describe("quoteLatch", () => {
  it("hedges the full amount when it is a whole number of lots", () => {
    const quote = quoteLatch({ lamports: sol(5), priceMicroUsd: usd(73), collateralHeadroomLamports: ROOM }, SOL_MARKET);
    expect(quote.baseLots).toBe(500n);
    expect(quote.hedgedLamports).toBe(sol(5));
    expect(quote.unhedgedLamports).toBe(0n);
    expect(quote.lockedValueMicroUsd).toBe(usd(365));
    expect(quote.feeMicroUsd).toBe(328_500n);
  });

  it("rounds the hedge down to whole lots and reports the remainder", () => {
    const quote = quoteLatch({ lamports: 1_234_567_890n, priceMicroUsd: usd(73), collateralHeadroomLamports: ROOM }, SOL_MARKET);
    expect(quote.hedgedLamports).toBe(1_230_000_000n);
    expect(quote.unhedgedLamports).toBe(4_567_890n);
    expect(quote.depositLamports).toBe(1_234_567_890n);
  });

  it("rounds the fee up so it is never understated", () => {
    const quote = quoteLatch({ lamports: sol(0.01), priceMicroUsd: 73_123_457n, collateralHeadroomLamports: ROOM }, SOL_MARKET);
    expect(quote.feeMicroUsd).toBe(659n);
  });

  it("clamps to remaining collateral capacity", () => {
    const quote = quoteLatch(
      { lamports: sol(10), priceMicroUsd: usd(73), collateralHeadroomLamports: sol(2.5) },
      SOL_MARKET,
    );
    expect(quote.depositLamports).toBe(sol(2.5));
    expect(quote.hedgedLamports).toBe(sol(2.5));
  });

  it("shows the locked value at the worst fill the slippage limit allows", () => {
    const quote = quoteLatch(
      { lamports: sol(5), priceMicroUsd: usd(73), collateralHeadroomLamports: ROOM },
      { ...SOL_MARKET, slippageBps: 50n },
    );
    expect(quote.worstPriceMicroUsd).toBe(72_635_000n);
    expect(quote.lockedValueMicroUsd).toBe(363_175_000n);
  });

  it("rejects amounts below one lot", () => {
    expect(() => quoteLatch({ lamports: 9_999_999n, priceMicroUsd: usd(73), collateralHeadroomLamports: ROOM }, SOL_MARKET)).toThrow(
      /minimum size/,
    );
  });

  it("rejects zero capacity, zero amount and non-positive price", () => {
    expect(() =>
      quoteLatch({ lamports: sol(1), priceMicroUsd: usd(73), collateralHeadroomLamports: 0n }, SOL_MARKET),
    ).toThrow(/capacity/);
    expect(() => quoteLatch({ lamports: 0n, priceMicroUsd: usd(73), collateralHeadroomLamports: ROOM }, SOL_MARKET)).toThrow(RangeError);
    expect(() => quoteLatch({ lamports: sol(1), priceMicroUsd: 0n, collateralHeadroomLamports: ROOM }, SOL_MARKET)).toThrow(RangeError);
  });

  it("rejects invalid market parameters", () => {
    expect(() =>
      quoteLatch({ lamports: sol(1), priceMicroUsd: usd(73), collateralHeadroomLamports: ROOM }, { ...SOL_MARKET, takerFeeBps: 10_001n }),
    ).toThrow(RangeError);
    expect(() =>
      quoteLatch({ lamports: sol(1), priceMicroUsd: usd(73), collateralHeadroomLamports: ROOM }, { ...SOL_MARKET, baseLotLamports: 0n }),
    ).toThrow(RangeError);
  });
});
