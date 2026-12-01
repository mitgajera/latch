import { describe, expect, it } from "vitest";
import { hourlyRateFromPercent } from "./funding";
import { annualizedPercent, formatAnnualPercent } from "./rate";

describe("annualizedPercent", () => {
  it("multiplies the hourly percent by 8760", () => {
    expect(annualizedPercent(hourlyRateFromPercent(0.001))).toBeCloseTo(8.76, 10);
  });

  it("keeps a negative rate negative", () => {
    // About -13.5% a year, as seen on Phoenix at the time of writing.
    expect(annualizedPercent(hourlyRateFromPercent(-0.00154))).toBeCloseTo(-13.4904, 10);
  });

  it("accepts the API's string form", () => {
    expect(annualizedPercent("10000000")).toBeCloseTo(8.76, 10);
    expect(annualizedPercent("0")).toBe(0);
  });
});

describe("formatAnnualPercent", () => {
  it("rounds to one decimal", () => {
    expect(formatAnnualPercent(8.76)).toBe("8.8%");
    expect(formatAnnualPercent(-13.4904)).toBe("-13.5%");
    expect(formatAnnualPercent(12)).toBe("12.0%");
  });

  it("reads a near-zero rate as 0%, never -0.0%", () => {
    expect(formatAnnualPercent(-0.04)).toBe("0%");
    expect(formatAnnualPercent(0)).toBe("0%");
  });
});
