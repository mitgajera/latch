// Phoenix's hourly rate arrives scaled so that 1e10 units are 1 percent per hour (see lib/latch/funding.ts).
const UNITS_PER_PERCENT = 10_000_000_000;
export const HOURS_PER_YEAR = 8_760;

// This hour's rate carried over a whole year. Only an indication: the rate changes every hour.
export function annualPercentFromHourlyRate(hourlyRate: bigint | string): number {
  return (Number(BigInt(hourlyRate)) / UNITS_PER_PERCENT) * HOURS_PER_YEAR;
}

// "+10.9%", "-2.4%" or "0.0%", never "-0.0%".
export function signedPercent(percent: number, digits = 1): string {
  const text = Math.abs(percent).toFixed(digits);
  if (Number(text) === 0) return `${(0).toFixed(digits)}%`;
  return `${percent < 0 ? "-" : "+"}${text}%`;
}

// Basis points as a plain percent: 4 -> "0.04%", 50 -> "0.5%".
export function bpsAsPercent(bps: bigint | string): string {
  const percent = Number(BigInt(bps)) / 100;
  return `${percent.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
}
