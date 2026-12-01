import { describe, expect, it } from "vitest";
import { pickHeroExample, type Point } from "./hero-example";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-01T04:00:00Z");

// One price every 4 hours for `days` days, ending now, from a function of days ago.
function series(days: number, price: (daysAgo: number) => number): Point[] {
  const points: Point[] = [];
  for (let i = days * 6; i >= 0; i--) points.push([NOW - (i * DAY) / 6, price(i / 6)]);
  return points;
}

describe("pickHeroExample", () => {
  it("latches at the high of the last 60 days when SOL has fallen since", () => {
    // Peaks at $122 50 days ago, falls to $73 now; an older $130 is outside the window.
    const points = series(90, (ago) => (ago > 70 ? 130 : ago >= 50 ? 100 + (70 - ago) * 1.1 : 122 - (50 - ago) * 0.98));
    const example = pickHeroExample(points)!;
    expect(example.kind).toBe("high");
    const [latchTime, latchPrice] = example.points[example.latchIndex];
    expect(latchPrice).toBeCloseTo(122, 0);
    expect(Math.round((NOW - latchTime) / DAY)).toBe(50);
    // Three days of lead-in before the latch, then everything to now.
    expect(Math.round((latchTime - example.points[0][0]) / DAY)).toBe(3);
    expect(example.points.at(-1)![0]).toBe(NOW);
  });

  it("shows the last week when SOL is near or above its recent high", () => {
    const rising = series(90, (ago) => 100 - ago * 0.2);
    const example = pickHeroExample(rising)!;
    expect(example.kind).toBe("week");
    expect(Math.round((NOW - example.points[0][0]) / DAY)).toBe(7);
    expect(example.latchIndex).toBe(Math.round((example.points.length - 1) * 0.05));

    const flat = series(90, () => 100);
    expect(pickHeroExample(flat)!.kind).toBe("week");
  });

  it("handles too little or unusable data", () => {
    expect(pickHeroExample([])).toBeNull();
    expect(pickHeroExample([[NOW, 73]])).toBeNull();
    expect(pickHeroExample([[NOW - DAY, 0], [NOW, 73]])).toBeNull();
  });
});
