import { floorScaled } from "./units";

// Phoenix serves SOL candles in 1h, 4h and 1d timeframes. Daily candles trail by up to a day, so
// the longer ranges use 4h candles to keep the latest point current.
export const HISTORY_RANGES = {
  "7d": { timeframe: "1h", limit: 168 },
  "30d": { timeframe: "4h", limit: 180 },
  "90d": { timeframe: "4h", limit: 540 },
} as const;

export type HistoryRange = keyof typeof HISTORY_RANGES;

export const DEFAULT_HISTORY_RANGE: HistoryRange = "7d";

export function isHistoryRange(value: unknown): value is HistoryRange {
  return typeof value === "string" && Object.hasOwn(HISTORY_RANGES, value);
}

// A missing range keeps the original 7 day response for existing callers.
export function parseHistoryRange(value: string | null): HistoryRange {
  if (value === null) return DEFAULT_HISTORY_RANGE;
  if (!isHistoryRange(value)) throw new RangeError(`range must be one of ${Object.keys(HISTORY_RANGES).join(", ")}`);
  return value;
}

export interface Candle {
  time: number;
  close: number;
}

// Candle closes as [time in ms, micro-USD], oldest first, skipping anything that is not a usable number.
export function toPricePoints(candles: readonly Candle[]): [number, bigint][] {
  return candles
    .filter((candle) => Number.isFinite(Number(candle.close)) && Number(candle.close) > 0 && Number.isFinite(Number(candle.time)))
    .map((candle): [number, bigint] => [Number(candle.time), floorScaled(Number(candle.close), 6)])
    .sort((a, b) => a[0] - b[0]);
}
