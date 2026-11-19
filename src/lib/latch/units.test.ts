import { describe, expect, it } from "vitest";
import { applyBps, applyBpsCeil, divCeil, floorScaled, formatDecimal, lamportsToMicroUsd } from "./units";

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

describe("formatDecimal", () => {
  it("prints scaled integers without trailing zeros", () => {
    expect(formatDecimal(73_120_000n, 6)).toBe("73.12");
    expect(formatDecimal(72_635_000n, 6)).toBe("72.635");
    expect(formatDecimal(-500_000n, 6)).toBe("-0.5");
    expect(formatDecimal(5n, 6)).toBe("0.000005");
    expect(formatDecimal(0n, 6)).toBe("0");
  });
});

describe("floorScaled", () => {
  it("scales prices to micro-USD exactly", () => {
    expect(floorScaled(73.34, 6)).toBe(73_340_000n);
    expect(floorScaled(0.1 + 0.2, 6)).toBe(300_000n);
    expect(floorScaled(64842, 6)).toBe(64_842_000_000n);
  });

  it("floors values with more precision than the scale", () => {
    expect(floorScaled(1.2345678, 6)).toBe(1_234_567n);
    expect(floorScaled(-1.2345678, 6)).toBe(-1_234_568n);
    expect(floorScaled(-1.5, 6)).toBe(-1_500_000n);
  });

  it("rejects non-finite values", () => {
    expect(() => floorScaled(Number.NaN, 6)).toThrow(RangeError);
  });
});
