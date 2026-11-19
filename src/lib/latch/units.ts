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
