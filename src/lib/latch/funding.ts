import { LAMPORTS_PER_SOL, divCeil, floorScaled } from "./units";

export const RATE_SCALE = 1_000_000_000_000n;
const PERCENT_DIGITS = 10;

// Phoenix reports current_funding_rate as a JSON number in percent per hour.
// Flooring truncates earnings toward zero and rounds costs away from zero.
export function hourlyRateFromPercent(percent: number): bigint {
  return floorScaled(percent, PERCENT_DIGITS);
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
