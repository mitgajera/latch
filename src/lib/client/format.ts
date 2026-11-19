const LAMPORTS = 1_000_000_000n;
const MICRO = 1_000_000n;

function groupThousands(whole: bigint): string {
  return whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function roundTo(value: bigint, unit: bigint): bigint {
  const half = unit / 2n;
  return value >= 0n ? (value + half) / unit : -((-value + half) / unit);
}

export function usd(microUsd: bigint | string, options: { sign?: boolean; cents?: boolean } = {}): string {
  const value = BigInt(microUsd);
  const cents = options.cents ?? true;
  const abs = value < 0n ? -value : value;
  const rounded = cents ? roundTo(abs, 10_000n) : roundTo(abs, MICRO);
  const sign = rounded === 0n ? "" : value < 0n ? "-" : options.sign ? "+" : "";
  if (!cents) return `${sign}$${groupThousands(rounded)}`;
  const totalCents = rounded;
  const whole = totalCents / 100n;
  const fraction = (totalCents % 100n).toString().padStart(2, "0");
  return `${sign}$${groupThousands(whole)}.${fraction}`;
}

export function sol(lamports: bigint | string, decimals = 2): string {
  const value = BigInt(lamports);
  const unit = 10n ** BigInt(9 - decimals);
  const rounded = value / unit;
  const scale = 10n ** BigInt(decimals);
  const whole = rounded / scale;
  const fraction = decimals > 0 ? `.${(rounded % scale).toString().padStart(decimals, "0")}` : "";
  return `${groupThousands(whole)}${fraction}`;
}

export function solToLamports(input: string): bigint | null {
  const match = /^(\d{0,9})(?:\.(\d{0,9}))?$/.exec(input.trim());
  if (!match) return null;
  const [, whole, fraction = ""] = match;
  if (!whole && !fraction) return null;
  return BigInt(whole || "0") * LAMPORTS + BigInt(fraction.padEnd(9, "0"));
}

export function abs(value: bigint | string): bigint {
  const n = BigInt(value);
  return n < 0n ? -n : n;
}

export function hasPrice(value: string | null): value is string {
  return value !== null && BigInt(value) > 0n;
}

export function multiple(numerator: bigint | string, denominator: bigint | string): string {
  const d = BigInt(denominator);
  if (d <= 0n) return "";
  const tenths = (BigInt(numerator) * 10n) / d;
  return `${tenths / 10n}.${tenths % 10n}×`;
}
