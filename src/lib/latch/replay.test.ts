import { describe, expect, it } from "vitest";
import { localDay, localDayStart, pointIndexAt, replayLatch } from "./replay";

const SOL = 1_000_000_000n;
const USD = 1_000_000n;

describe("replayLatch", () => {
  it("keeps more when SOL fell after the latch", () => {
    const result = replayLatch(10n * SOL, 94n * USD, 72n * USD);
    expect(result.latchedMicroUsd).toBe(940n * USD);
    expect(result.notLatchedMicroUsd).toBe(720n * USD);
    expect(result.differenceMicroUsd).toBe(220n * USD);
    expect(result.outcome).toBe("latch");
    expect(result.changeBps).toBe(-2340n);
  });

  it("says so honestly when holding plain SOL did better", () => {
    const result = replayLatch(10n * SOL, 72n * USD, 94n * USD);
    expect(result.differenceMicroUsd).toBe(-220n * USD);
    expect(result.outcome).toBe("hold");
    expect(result.changeBps).toBe(3055n);
  });

  it("calls differences under a cent the same", () => {
    expect(replayLatch(SOL / 1000n, 80_000_000n, 80_004_000n).outcome).toBe("same");
    expect(replayLatch(SOL, 80_000_000n, 80_005_000n).outcome).toBe("same");
    expect(replayLatch(SOL, 80_000_000n, 80_010_000n).outcome).toBe("hold");
    expect(replayLatch(SOL, 80_010_000n, 80_000_000n).outcome).toBe("latch");
  });

  it("keeps the difference equal to the two amounts in whole cents", () => {
    const result = replayLatch(2_500_000_000n, 70_250_000n, 72_880_000n);
    expect(result.latchedMicroUsd).toBe(175_620_000n);
    expect(result.notLatchedMicroUsd).toBe(182_200_000n);
    expect(result.differenceMicroUsd).toBe(-6_580_000n);
  });

  it("works on fractional SOL", () => {
    expect(replayLatch(1_500_000_000n, 70_500_000n, 70_500_000n).latchedMicroUsd).toBe(105_750_000n);
  });

  it("refuses prices that are not positive", () => {
    expect(() => replayLatch(SOL, 0n, USD)).toThrow(RangeError);
    expect(() => replayLatch(SOL, USD, -1n)).toThrow(RangeError);
    expect(() => replayLatch(-1n, USD, USD)).toThrow(RangeError);
  });
});

describe("pointIndexAt", () => {
  const points = [
    [100, "a"],
    [200, "b"],
    [300, "c"],
  ] as const;

  it("finds the first point at or after the moment", () => {
    expect(pointIndexAt(points, 0)).toBe(0);
    expect(pointIndexAt(points, 100)).toBe(0);
    expect(pointIndexAt(points, 150)).toBe(1);
    expect(pointIndexAt(points, 300)).toBe(2);
  });

  it("falls back to the latest point, or -1 with no points", () => {
    expect(pointIndexAt(points, 999)).toBe(2);
    expect(pointIndexAt([], 0)).toBe(-1);
  });
});

describe("local days", () => {
  it("round-trips a calendar day", () => {
    const start = localDayStart("2026-10-21");
    expect(start).not.toBeNull();
    expect(localDay(start!)).toBe("2026-10-21");
    expect(localDay(start! + 23 * 3_600_000)).toBe("2026-10-21");
  });

  it("rejects text that is not a real date", () => {
    for (const day of ["", "2026-2-1", "2026-02-30", "2026-13-01", "21/10/2026", "2026-10-21T00:00"]) {
      expect(localDayStart(day)).toBeNull();
    }
  });
});
