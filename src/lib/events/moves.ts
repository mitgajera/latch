import type { MarketEvent } from "./calendar";

const HOUR = 3_600_000;
export const MOVE_SPAN_MS = 24 * HOUR;
// The starting price must come from a close this close to the announcement, or the move is not shown.
const MAX_START_GAP_MS = 8 * HOUR;
const MIN_POINTS_AFTER = 3;

export interface EventMove {
  event: MarketEvent;
  // The last close at or before the announcement, in micro-dollars.
  startMicroUsd: bigint;
  // The largest move away from the start within a day after, in basis points, with its sign.
  swingBps: number;
  // Closes from a day before to a day after the announcement, for a small chart.
  window: [number, bigint][];
}

// How far SOL moved within a day of `event`, from closes as [time in ms, micro-dollars], oldest first.
// Null when the history does not cover the announcement and the day after it.
export function moveAround(event: MarketEvent, points: readonly [number, bigint][]): EventMove | null {
  let start: [number, bigint] | undefined;
  for (const point of points) {
    if (point[0] > event.at) break;
    start = point;
  }
  if (!start || start[1] <= 0n || event.at - start[0] > MAX_START_GAP_MS) return null;

  // The whole day after must be covered, or a bigger move late in it would go unseen.
  const last = points.at(-1);
  if (!last || last[0] < event.at + MOVE_SPAN_MS) return null;
  const after = points.filter(([time]) => time > event.at && time <= event.at + MOVE_SPAN_MS);
  if (after.length < MIN_POINTS_AFTER) return null;

  let swingBps = 0;
  for (const [, price] of after) {
    const bps = Number(((price - start[1]) * 10_000n) / start[1]);
    if (Math.abs(bps) > Math.abs(swingBps)) swingBps = bps;
  }

  const window = points.filter(([time]) => time >= event.at - MOVE_SPAN_MS && time <= event.at + MOVE_SPAN_MS);
  return { event, startMicroUsd: start[1], swingBps, window };
}

// The typical size of the moves, ignoring direction, in basis points. Null for no moves.
export function averageSwingBps(moves: readonly EventMove[]): number | null {
  if (!moves.length) return null;
  return Math.round(moves.reduce((sum, move) => sum + Math.abs(move.swingBps), 0) / moves.length);
}
