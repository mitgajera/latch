import { describe, expect, it } from "vitest";
import { liquidationPriceMicroUsd, riskMultipleBps, safetyLevel, type Position } from "./risk";
import { SOL_MARKET, sol, usd } from "./test-market";
import { BPS, LAMPORTS_PER_SOL } from "./units";

const latched = (amount: number, entry: number, usdc = 0n): Position => ({
  collateralLamports: sol(amount),
  shortLamports: sol(amount),
  entryPriceMicroUsd: usd(entry),
  usdcBalanceMicroUsd: usdc,
});

function effectiveMinusMaintenance(position: Position, price: bigint): bigint {
  const { collateralLamports: S, shortLamports: q, entryPriceMicroUsd: E, usdcBalanceMicroUsd: U } = position;
  const { collateralWeightBps: w, maxLeverage: L, maintenanceBps: m } = SOL_MARKET;
  const effective = (w * S * price) / (BPS * LAMPORTS_PER_SOL) + (q * (E - price)) / LAMPORTS_PER_SOL + U;
  const maintenance = (q * price * m) / (LAMPORTS_PER_SOL * L * BPS);
  return effective - maintenance;
}

describe("liquidationPriceMicroUsd", () => {
  it("puts a fully collateralised 1x short at about 4.55x entry", () => {
    const price = liquidationPriceMicroUsd(latched(5, 73), SOL_MARKET);
    expect(price).not.toBeNull();
    expect(price! * 1000n / usd(73)).toBe(4545n);
  });

  it("is the exact boundary: healthy just below, liquidatable just above", () => {
    const position = latched(5, 73);
    const price = liquidationPriceMicroUsd(position, SOL_MARKET)!;
    expect(effectiveMinusMaintenance(position, price - 1_000n)).toBeGreaterThan(0n);
    expect(effectiveMinusMaintenance(position, price + 1_000n)).toBeLessThan(0n);
  });

  it("drops sharply when the collateral weight or leverage is lower", () => {
    const base = liquidationPriceMicroUsd(latched(5, 73), SOL_MARKET)!;
    const thinCollateral = liquidationPriceMicroUsd(latched(5, 73), { ...SOL_MARKET, collateralWeightBps: 5_000n })!;
    const lowLeverage = liquidationPriceMicroUsd(latched(5, 73), { ...SOL_MARKET, maxLeverage: 1n })!;
    expect(thinCollateral * 100n / usd(73)).toBe(192n);
    expect(lowLeverage * 100n / usd(73)).toBe(142n);
    expect(thinCollateral).toBeLessThan(base);
  });

  it("rejects negative position amounts", () => {
    expect(() => liquidationPriceMicroUsd({ ...latched(5, 73), collateralLamports: -1n }, SOL_MARKET)).toThrow(RangeError);
    expect(() => liquidationPriceMicroUsd({ ...latched(5, 73), entryPriceMicroUsd: -1n }, SOL_MARKET)).toThrow(RangeError);
  });

  it("moves down when the USDC balance is negative after fees", () => {
    const clean = liquidationPriceMicroUsd(latched(5, 73), SOL_MARKET)!;
    const withDebt = liquidationPriceMicroUsd(latched(5, 73, -usd(50)), SOL_MARKET)!;
    expect(withDebt).toBeLessThan(clean);
  });

  it("returns null when collateral alone outruns any price rise", () => {
    const position: Position = { ...latched(5, 73), collateralLamports: sol(20) };
    expect(liquidationPriceMicroUsd(position, SOL_MARKET)).toBeNull();
  });

  it("returns null with no short and zero when debt exceeds the entry value", () => {
    expect(liquidationPriceMicroUsd({ ...latched(5, 73), shortLamports: 0n }, SOL_MARKET)).toBeNull();
    expect(liquidationPriceMicroUsd(latched(1, 73, -usd(500)), SOL_MARKET)).toBe(0n);
  });
});

describe("riskMultipleBps and safetyLevel", () => {
  it("reports how far price can rise as a multiple of today's price", () => {
    const multiple = riskMultipleBps(latched(5, 73), SOL_MARKET, usd(73))!;
    expect(multiple).toBe(45_454n);
    expect(safetyLevel(multiple)).toBe("safe");
  });

  it("degrades as price climbs toward the liquidation price", () => {
    const position = latched(5, 73);
    expect(safetyLevel(riskMultipleBps(position, SOL_MARKET, usd(73 * 2))!)).toBe("watch");
    expect(safetyLevel(riskMultipleBps(position, SOL_MARKET, usd(73 * 4))!)).toBe("danger");
  });

  it("treats a position that cannot be liquidated as safe", () => {
    expect(safetyLevel(null)).toBe("safe");
  });

  it("rejects a non-positive current price", () => {
    expect(() => riskMultipleBps(latched(5, 73), SOL_MARKET, 0n)).toThrow(RangeError);
  });
});
