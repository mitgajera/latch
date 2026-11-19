import { describe, expect, it } from "vitest";
import { fundingPerDayMicroUsd, fundingPerHourMicroUsd, hourlyRateFromPercent, RATE_SCALE } from "./funding";
import { sol, usd } from "./test-market";

describe("hourlyRateFromPercent", () => {
  it("converts percent per hour into a scaled fraction", () => {
    expect(hourlyRateFromPercent(0.001)).toBe(RATE_SCALE / 100_000n);
    expect(hourlyRateFromPercent(0.000568197960169)).toBe(5_681_979n);
    expect(hourlyRateFromPercent(0)).toBe(0n);
  });

  it("handles values JavaScript prints in exponent form", () => {
    expect(String(5e-7)).toBe("5e-7");
    expect(hourlyRateFromPercent(5e-7)).toBe(5_000n);
  });

  it("truncates extra precision on earnings and rounds costs away from zero", () => {
    expect(hourlyRateFromPercent(0.00056819796016912)).toBe(5_681_979n);
    expect(hourlyRateFromPercent(-0.00056819796016912)).toBe(-5_681_980n);
  });

  it("does not treat binary floating point noise as extra precision", () => {
    expect((0.001).toFixed(20)).not.toBe("0.00100000000000000000");
    expect(hourlyRateFromPercent(-0.001)).toBe(-(RATE_SCALE / 100_000n));
    expect(hourlyRateFromPercent(-0.00133)).toBe(-13_300_000n);
  });

  it("handles large and exponent-form values on both sides of the point", () => {
    expect(hourlyRateFromPercent(12.5)).toBe(125_000_000_000n);
    expect(hourlyRateFromPercent(1.5e-12)).toBe(0n);
    expect(hourlyRateFromPercent(-1.5e-12)).toBe(-1n);
  });

  it("rejects non-finite input", () => {
    expect(() => hourlyRateFromPercent(Number.NaN)).toThrow(RangeError);
    expect(() => hourlyRateFromPercent(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("funding estimates", () => {
  it("estimates earnings on a $365 short at 0.00133% per hour", () => {
    const rate = hourlyRateFromPercent(0.00133);
    expect(fundingPerHourMicroUsd(sol(5), usd(73), rate)).toBe(4_854n);
    expect(fundingPerDayMicroUsd(sol(5), usd(73), rate)).toBe(116_508n);
  });

  it("never understates what shorts pay", () => {
    const rate = hourlyRateFromPercent(-0.00133);
    expect(fundingPerHourMicroUsd(sol(5), usd(73), rate)).toBe(-4_855n);
  });
});
