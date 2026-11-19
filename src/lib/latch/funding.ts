import { LAMPORTS_PER_SOL, divCeil } from "./units";

export const RATE_SCALE = 1_000_000_000_000n;

// Phoenix reports current_funding_rate as a JSON number in percent per hour.
// Truncates toward zero for earnings and rounds away from zero for costs.
export function hourlyRateFromPercent(percent: number): bigint {
  if (!Number.isFinite(percent)) throw new RangeError("funding rate must be finite");
  const fixed = Math.abs(percent).toFixed(20);
  const [whole, fraction] = fixed.split(".");
  const kept = BigInt(whole + fraction.slice(0, 10));
  const truncated = /[1-9]/.test(fraction.slice(10));
  if (percent >= 0) return kept;
  return -(truncated ? kept + 1n : kept);
}

function scaleRounded(value: bigint): bigint {
  return value >= 0n ? value / RATE_SCALE : -divCeil(-value, RATE_SCALE);
}

export function fundingPerHourMicroUsd(
  shortLamports: bigint,
  priceMicroUsd: bigint,
  hourlyRate: bigint,
): bigint {
  const notional = (shortLamports * priceMicroUsd) / LAMPORTS_PER_SOL;
  return scaleRounded(notional * hourlyRate);
}

export function fundingPerDayMicroUsd(
  shortLamports: bigint,
  priceMicroUsd: bigint,
  hourlyRate: bigint,
): bigint {
  return fundingPerHourMicroUsd(shortLamports, priceMicroUsd, hourlyRate * 24n);
}
