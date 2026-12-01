import { describe, expect, it } from "vitest";
import { hourlyRateFromPercent } from "@/lib/latch/funding";
import { annualPercentFromHourlyRate, bpsAsPercent, signedPercent } from "./rate";

describe("annualPercentFromHourlyRate", () => {
  it("multiplies the hourly percent by the hours in a year", () => {
    expect(annualPercentFromHourlyRate(hourlyRateFromPercent(0.001))).toBeCloseTo(8.76, 10);
    expect(annualPercentFromHourlyRate(hourlyRateFromPercent(0.00124656995802))).toBeCloseTo(10.92, 2);
  });

  it("keeps the sign of a negative rate and accepts the API's string form", () => {
    expect(annualPercentFromHourlyRate(hourlyRateFromPercent(-0.002).toString())).toBeCloseTo(-17.52, 10);
    expect(annualPercentFromHourlyRate("0")).toBe(0);
  });
});

describe("signedPercent", () => {
  it("signs both directions and never shows a negative zero", () => {
    expect(signedPercent(10.92)).toBe("+10.9%");
    expect(signedPercent(-2.449)).toBe("-2.4%");
    expect(signedPercent(-0.01)).toBe("0.0%");
    expect(signedPercent(0)).toBe("0.0%");
  });
});

describe("bpsAsPercent", () => {
  it("writes basis points as a plain percent", () => {
    expect(bpsAsPercent("4")).toBe("0.04%");
    expect(bpsAsPercent(50n)).toBe("0.5%");
    expect(bpsAsPercent("0")).toBe("0%");
  });
});
