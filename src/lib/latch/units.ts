export const LAMPORTS_PER_SOL = 1_000_000_000n;
export const BPS = 10_000n;

export function divCeil(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError("denominator must be positive");
  if (numerator <= 0n) return numerator / denominator;
  return (numerator + denominator - 1n) / denominator;
}

export function lamportsToMicroUsd(lamports: bigint, priceMicroUsd: bigint): bigint {
  return (lamports * priceMicroUsd) / LAMPORTS_PER_SOL;
}

export function applyBps(value: bigint, bps: bigint): bigint {
  return (value * bps) / BPS;
}

export function applyBpsCeil(value: bigint, bps: bigint): bigint {
  return divCeil(value * bps, BPS);
}

export function formatDecimal(value: bigint, decimals: number): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = digits.slice(digits.length - decimals).replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

function exactDigits(value: number): { digits: string; pointAt: number } {
  const [mantissa, exponent = "0"] = String(value).split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  const pointAt = whole.length + Number(exponent);
  if (pointAt >= 0) return { digits: whole + fraction, pointAt };
  return { digits: "0".repeat(-pointAt) + whole + fraction, pointAt: 0 };
}

// Converts a JS number to an integer scaled by 10^decimals using its shortest
// exact decimal form (no binary float noise), rounding toward negative infinity.
export function floorScaled(value: number, decimals: number): bigint {
  if (!Number.isFinite(value)) throw new RangeError("value must be finite");
  const { digits, pointAt } = exactDigits(Math.abs(value));
  const end = pointAt + decimals;
  const magnitude = BigInt(digits.slice(0, end).padEnd(end, "0") || "0");
  if (value >= 0) return magnitude;
  return -(/[1-9]/.test(digits.slice(end)) ? magnitude + 1n : magnitude);
}
