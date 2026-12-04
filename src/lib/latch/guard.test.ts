import { describe, expect, it } from "vitest";
import { GUARD_HOURS, guardTriggered, yearlyPercent } from "./guard";

const hours = (values: number[]) => values.map((percentPerHour, i) => ({ timestamp: 1_800_000_000 + i * 3600, percentPerHour }));

describe("guardTriggered", () => {
  it("stays off while latched SOL earns", () => {
    expect(guardTriggered(hours([0.0012, 0.0011, 0.001, 0.0013, 0.0012, 0.0011]))).toBe(false);
  });
  it("needs every recent hour negative", () => {
    expect(guardTriggered(hours([-0.002, -0.002, -0.002, 0.0001, -0.002, -0.002]))).toBe(false);
  });
  it("ignores a stretch only just under zero", () => {
    expect(guardTriggered(hours([-0.0001, -0.0001, -0.0001, -0.0001, -0.0001, -0.0001]))).toBe(false);
  });
  it("fires when every recent hour pays and the total passes the floor", () => {
    expect(guardTriggered(hours([0.002, -0.0008, -0.0006, -0.0007, -0.0005, -0.0009, -0.0006]))).toBe(true);
  });
  it("needs a full window of history", () => {
    expect(guardTriggered(hours(Array(GUARD_HOURS - 1).fill(-0.01)))).toBe(false);
  });
  it("reads the newest hours whatever order they arrive in", () => {
    const rates = hours([-0.001, -0.001, -0.001, -0.001, -0.001, -0.001, 0.003]).reverse();
    expect(guardTriggered(rates)).toBe(false);
  });
});

describe("yearlyPercent", () => {
  it("turns an hourly percent into a yearly one", () => {
    expect(yearlyPercent(0.00125)).toBeCloseTo(10.95, 2);
    expect(yearlyPercent(-0.0005)).toBeCloseTo(-4.38, 2);
  });
});
