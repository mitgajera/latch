import { describe, expect, it } from "vitest";
import { eventById } from "./calendar";
import { averageSwingBps, moveAround } from "./moves";

const HOUR = 3_600_000;
const event = eventById("rates-2026-10-27")!;
const at = event.at;
const usd = (dollars: number) => BigInt(Math.round(dollars * 1e6));

// 4 hour closes from two days before to two days after, all at $100 unless overridden.
function series(overrides: Record<number, number> = {}): [number, bigint][] {
  const points: [number, bigint][] = [];
  for (let h = -48; h <= 48; h += 4) points.push([at + h * HOUR, usd(overrides[h] ?? 100)]);
  return points;
}

describe("moveAround", () => {
  it("takes the largest move within a day after, keeping its sign", () => {
    const move = moveAround(event, series({ 4: 103, 8: 94, 12: 101 }))!;
    expect(move.startMicroUsd).toBe(usd(100));
    expect(move.swingBps).toBe(-600);
  });

  it("ignores moves before the announcement and more than a day after", () => {
    expect(moveAround(event, series({ [-4]: 130, 28: 60 }))!.swingBps).toBe(0);
    expect(moveAround(event, series({ 24: 110 }))!.swingBps).toBe(1000);
  });

  it("keeps a day either side for the chart", () => {
    const move = moveAround(event, series())!;
    expect(move.window[0][0]).toBe(at - 24 * HOUR);
    expect(move.window.at(-1)![0]).toBe(at + 24 * HOUR);
    expect(move.window).toHaveLength(13);
  });

  it("returns null when history does not cover the announcement and the day after", () => {
    expect(moveAround(event, [])).toBeNull();
    expect(moveAround(event, series().filter(([time]) => time > at))).toBeNull();
    expect(moveAround(event, series().filter(([time]) => time <= at + 4 * HOUR))).toBeNull();
    // Enough closes after, but history stops halfway through the day.
    expect(moveAround(event, series().filter(([time]) => time <= at + 12 * HOUR))).toBeNull();
    // The nearest close before is too far back to stand for the price at the announcement.
    expect(moveAround(event, series().filter(([time]) => time <= at - 12 * HOUR || time > at))).toBeNull();
  });
});

describe("averageSwingBps", () => {
  it("averages the size of the moves, ignoring direction", () => {
    const up = moveAround(event, series({ 4: 104 }))!;
    const down = moveAround(event, series({ 4: 98 }))!;
    expect(averageSwingBps([up, down])).toBe(300);
    expect(averageSwingBps([])).toBeNull();
  });
});
