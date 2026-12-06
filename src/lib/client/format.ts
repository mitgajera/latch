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

// Dollars as a user types them: optional "$", whole dollars with or without correct thousands
// commas, and at most two decimals (cents). Anything else is null.
export function usdToMicro(input: string): bigint | null {
  const match = /^\$?(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d{0,2}))?$/.exec(input.trim());
  if (!match) return null;
  const [, grouped, fraction = ""] = match;
  const whole = grouped.replaceAll(",", "");
  if (!whole && !fraction) return null;
  if (whole.length > 12) return null;
  return BigInt(whole || "0") * MICRO + BigInt(fraction.padEnd(6, "0"));
}

// Plain editable dollars, cents rounded down: "500" or "500.25". No "$" and no commas.
export function microToUsdInput(microUsd: bigint): string {
  const cents = microUsd > 0n ? microUsd / 10_000n : 0n;
  const fraction = cents % 100n;
  return fraction === 0n ? `${cents / 100n}` : `${cents / 100n}.${fraction.toString().padStart(2, "0")}`;
}

// Plain editable SOL at full precision without trailing zeros: "6.7234".
export function lamportsToSolInput(lamports: bigint): string {
  const value = lamports > 0n ? lamports : 0n;
  const fraction = (value % LAMPORTS).toString().padStart(9, "0").replace(/0+$/, "");
  return fraction ? `${value / LAMPORTS}.${fraction}` : `${value / LAMPORTS}`;
}

// SOL bought by a dollar amount at a price, rounded down. Null without a usable price.
export function usdToLamports(usdMicro: bigint, priceMicroUsd: bigint): bigint | null {
  if (priceMicroUsd <= 0n) return null;
  return (usdMicro * LAMPORTS) / priceMicroUsd;
}

// Dollar value of SOL at a price, rounded down.
export function lamportsToUsd(lamports: bigint, priceMicroUsd: bigint): bigint {
  return (lamports * priceMicroUsd) / LAMPORTS;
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

// Dollars for summary rows: exact below $10,000, compact above it ("$12.4K", "$1.25M"), so a row
// never wraps on a phone. Rounds down, so a compact figure never claims more than the exact one.
export function usdCompact(microUsd: bigint | string): string {
  const value = BigInt(microUsd);
  const abs = value < 0n ? -value : value;
  if (abs < 10_000n * MICRO) return usd(value);
  const sign = value < 0n ? "-" : "";
  const [unit, suffix] = abs >= 1_000_000_000n * MICRO ? [1_000_000_000n, "B"] : abs >= 1_000_000n * MICRO ? [1_000_000n, "M"] : [1_000n, "K"];
  // Three significant digits: $12.4K, $124K, $1.25M.
  const whole = abs / (unit * MICRO);
  const decimals = whole >= 100n ? 0 : whole >= 10n ? 1 : 2;
  const scaled = (abs * 10n ** BigInt(decimals)) / (unit * MICRO);
  const scale = 10n ** BigInt(decimals);
  const text =
    decimals === 0 ? `${scaled}` : `${scaled / scale}.${(scaled % scale).toString().padStart(decimals, "0")}`.replace(/\.?0+$/, "");
  return `${sign}$${text}${suffix}`;
}
