import { LAMPORTS_PER_SOL, divCeil } from "./units";

export const RATE_SCALE = 1_000_000_000_000n;
const PERCENT_DIGITS = 10;

function exactDigits(value: number): { digits: string; pointAt: number } {
  const [mantissa, exponent = "0"] = String(value).split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  const pointAt = whole.length + Number(exponent);
  if (pointAt >= 0) return { digits: whole + fraction, pointAt };
  return { digits: "0".repeat(-pointAt) + whole + fraction, pointAt: 0 };
}

// Phoenix reports current_funding_rate as a JSON number in percent per hour.
// Uses the number's shortest exact decimal form, truncates earnings toward zero
// and rounds costs away from zero.
export function hourlyRateFromPercent(percent: number): bigint {
  if (!Number.isFinite(percent)) throw new RangeError("funding rate must be finite");
  const { digits, pointAt } = exactDigits(Math.abs(percent));
  const end = pointAt + PERCENT_DIGITS;
  const magnitude = BigInt(digits.slice(0, end).padEnd(end, "0"));
  const rest = digits.slice(end);
  if (percent >= 0) return magnitude;
  return -(/[1-9]/.test(rest) ? magnitude + 1n : magnitude);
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
