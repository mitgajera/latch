import { describe, expect, it } from "vitest";
import { applyBps, applyBpsCeil, divCeil, formatDecimal, lamportsToMicroUsd, parseDecimal } from "./units";

describe("divCeil", () => {
  it("rounds positive values up", () => {
    expect(divCeil(10n, 3n)).toBe(4n);
    expect(divCeil(9n, 3n)).toBe(3n);
  });

  it("returns zero and truncates negatives toward zero", () => {
    expect(divCeil(0n, 7n)).toBe(0n);
    expect(divCeil(-10n, 3n)).toBe(-3n);
  });

  it("rejects a non-positive denominator", () => {
    expect(() => divCeil(1n, 0n)).toThrow(RangeError);
    expect(() => divCeil(1n, -2n)).toThrow(RangeError);
  });
});

describe("bps helpers", () => {
  it("floors and ceils correctly", () => {
    expect(applyBps(1_000_001n, 35n)).toBe(3_500n);
    expect(applyBpsCeil(1_000_001n, 35n)).toBe(3_501n);
  });
});

describe("lamportsToMicroUsd", () => {
  it("values 5 SOL at $73.00", () => {
    expect(lamportsToMicroUsd(5_000_000_000n, 73_000_000n)).toBe(365_000_000n);
  });

  it("floors sub-micro remainders", () => {
    expect(lamportsToMicroUsd(1n, 73_000_000n)).toBe(0n);
  });
});

describe("parseDecimal and formatDecimal", () => {
  it("round-trips values", () => {
    expect(parseDecimal("73.12", 6)).toBe(73_120_000n);
    expect(parseDecimal("-0.5", 6)).toBe(-500_000n);
    expect(parseDecimal("12", 2)).toBe(1_200n);
    expect(formatDecimal(73_120_000n, 6)).toBe("73.12");
    expect(formatDecimal(-500_000n, 6)).toBe("-0.5");
    expect(formatDecimal(0n, 6)).toBe("0");
  });

  it("allows trailing zeros beyond the scale but rejects real precision loss", () => {
    expect(parseDecimal("1.2300", 2)).toBe(123n);
    expect(() => parseDecimal("1.234", 2)).toThrow(RangeError);
  });

  it("rejects malformed input", () => {
    for (const bad of ["", "abc", "1e5", "1.", ".5", "1,000"]) {
      expect(() => parseDecimal(bad, 6)).toThrow(RangeError);
    }
  });
});
