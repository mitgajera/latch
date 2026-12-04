import { hourlyRateFromPercent, RATE_SCALE } from "./funding";

// The earnings guard unlatches only when latched SOL has been paying, not earning, for a sustained
// stretch: every one of the last GUARD_HOURS settled hours negative, and their total past a floor so
// a few hours just under zero do not count. Rates are percent per hour, scaled like the rest of Latch.

export const GUARD_HOURS = 6;
// About 4.4% a year paid out, over the window as a whole.
export const GUARD_FLOOR_PERCENT_PER_HOUR = 0.0005;

export interface HourlyRate {
  timestamp: number;
  percentPerHour: number;
}

export function guardTriggered(rates: readonly HourlyRate[], hours = GUARD_HOURS): boolean {
  const recent = [...rates].sort((a, b) => a.timestamp - b.timestamp).slice(-hours);
  if (recent.length < hours) return false;
  const scaled = recent.map((r) => hourlyRateFromPercent(r.percentPerHour));
  if (scaled.some((r) => r >= 0n)) return false;
  const total = scaled.reduce((sum, r) => sum + r, 0n);
  return total <= -hourlyRateFromPercent(GUARD_FLOOR_PERCENT_PER_HOUR) * BigInt(hours);
}

// Yearly percent from an hourly percent, for plain-words copy.
export function yearlyPercent(percentPerHour: number): number {
  return Number((hourlyRateFromPercent(percentPerHour) * 24n * 365n * 10_000n) / RATE_SCALE) / 100;
}
