// Which stretch of real SOL prices the landing example shows, and where it latches.
// Prices are [time in ms, dollars], oldest first.

export type Point = [number, number];

const DAY = 86_400_000;
// Look back this far for the high the example latches at.
export const HIGH_LOOKBACK_DAYS = 60;
// Only tell the "it fell, the latch held" story when SOL is at least this far below that high.
export const MIN_FALL = 0.05;
// Show this much of the run-up before the latch, so the chart has a lead-in.
const LEAD_IN_MS = 3 * DAY;
// Without a fall, the example is the last week, latched near its start (the earlier behaviour).
const WEEK_MS = 7 * DAY;
const WEEK_LATCH_AT = 0.05;

export interface HeroExample {
  points: Point[];
  latchIndex: number;
  // "high": latched at the recent high to show a fall. "week": the plain last week.
  kind: "high" | "week";
}

export function pickHeroExample(all: readonly Point[]): HeroExample | null {
  const points = all.filter(([t, p]) => Number.isFinite(t) && p > 0);
  if (points.length < 2) return null;
  const last = points[points.length - 1];

  let highIndex = -1;
  points.forEach(([t, p], index) => {
    if (t >= last[0] - HIGH_LOOKBACK_DAYS * DAY && (highIndex < 0 || p > points[highIndex][1])) highIndex = index;
  });
  if (highIndex >= 0 && highIndex < points.length - 1 && last[1] <= points[highIndex][1] * (1 - MIN_FALL)) {
    const start = points.findIndex(([t]) => t >= points[highIndex][0] - LEAD_IN_MS);
    const shown = points.slice(start);
    return { points: shown, latchIndex: highIndex - start, kind: "high" };
  }

  const week = points.filter(([t]) => t >= last[0] - WEEK_MS);
  if (week.length < 2) return null;
  return { points: week, latchIndex: Math.round((week.length - 1) * WEEK_LATCH_AT), kind: "week" };
}
