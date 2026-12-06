// "Protected moments": how far SOL moved while an automatic latch held its dollar value.

// The price at the hourly point nearest `at`, or null when no point is within `maxGapMs`.
export function priceNear(points: readonly [number, bigint][], at: number, maxGapMs = 2 * 3_600_000): bigint | null {
  let best: [number, bigint] | null = null;
  for (const point of points) {
    if (!best || Math.abs(point[0] - at) < Math.abs(best[0] - at)) best = point;
  }
  return best && Math.abs(best[0] - at) <= maxGapMs ? best[1] : null;
}

// SOL's move between two moments in percent, to one decimal, or null when either price is unknown.
export function movePercent(points: readonly [number, bigint][], start: number, end: number): number | null {
  const from = priceNear(points, start);
  const to = priceNear(points, end);
  if (from === null || to === null || from === 0n) return null;
  return Number(((to - from) * 1000n) / from) / 10;
}
