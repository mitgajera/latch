// Phoenix's hourly rate arrives scaled by 10^10 (percent per hour, see hourlyRateFromPercent).
const RATE_UNITS_PER_PERCENT = 10_000_000_000;
export const HOURS_PER_YEAR = 8760;

// Today's hourly rate stretched over a year, in percent. Simple, not compounded: an honest
// "if this hour repeated all year" figure, which the rate itself will not do.
export function annualizedPercent(hourlyRate: bigint | string): number {
  return (Number(BigInt(hourlyRate)) / RATE_UNITS_PER_PERCENT) * HOURS_PER_YEAR;
}

// "13.5%", "-13.5%", "0.2%". One decimal, and a value that rounds to zero reads as "0%".
export function formatAnnualPercent(percent: number): string {
  const tenths = Math.round(percent * 10);
  if (tenths === 0) return "0%";
  return `${tenths < 0 ? "-" : ""}${(Math.abs(tenths) / 10).toFixed(1)}%`;
}
