import { describe, expect, it } from "vitest";
import { GUARD_HOURS, guardTriggered, yearlyPercent } from "./guard";

const NOW = 1_800_000_000 + 7 * 3600;
const hours = (values: number[]) => values.map((percentPerHour, i) => ({ timestamp: 1_800_000_000 + i * 3600, percentPerHour }));

describe("guardTriggered", () => {
  it("stays off while latched SOL earns", () => {
    expect(guardTriggered(hours([0.0012, 0.0011, 0.001, 0.0013, 0.0012, 0.0011]), NOW)).toBe(false);
  });
  it("needs every recent hour negative", () => {
    expect(guardTriggered(hours([-0.002, -0.002, -0.002, 0.0001, -0.002, -0.002]), NOW)).toBe(false);
  });
  it("ignores a stretch only just under zero", () => {
    expect(guardTriggered(hours([-0.0001, -0.0001, -0.0001, -0.0001, -0.0001, -0.0001]), NOW)).toBe(false);
  });
  it("fires when every recent hour pays and the total passes the floor", () => {
    expect(guardTriggered(hours([0.002, -0.0008, -0.0006, -0.0007, -0.0005, -0.0009, -0.0006]), NOW)).toBe(true);
  });
  it("needs a full window of history", () => {
    expect(guardTriggered(hours(Array(GUARD_HOURS - 1).fill(-0.01)), NOW)).toBe(false);
  });
  it("reads the newest hours whatever order they arrive in", () => {
    const rates = hours([-0.001, -0.001, -0.001, -0.001, -0.001, -0.001, 0.003]).reverse();
    expect(guardTriggered(rates, NOW)).toBe(false);
  });
});

describe("guardTriggered freshness", () => {
  const paying = [-0.001, -0.001, -0.001, -0.001, -0.001, -0.001];
  it("refuses stale history", () => {
    expect(guardTriggered(hours(paying), NOW)).toBe(true);
    expect(guardTriggered(hours(paying), NOW + 3 * 3600)).toBe(false);
  });
  it("refuses a window with a missing hour", () => {
    const gappy = hours(paying).map((r, i) => (i >= 3 ? { ...r, timestamp: r.timestamp + 7200 } : r));
    expect(guardTriggered(gappy, NOW + 7200)).toBe(false);
  });
});

describe("yearlyPercent", () => {
  it("turns an hourly percent into a yearly one", () => {
    expect(yearlyPercent(0.00125)).toBeCloseTo(10.95, 2);
    expect(yearlyPercent(-0.0005)).toBeCloseTo(-4.38, 2);
  });
});
