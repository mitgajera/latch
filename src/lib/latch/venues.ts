// "Where SOL earns": what holding a latched (1x hedged) SOL position earns or costs a year on each
// venue, plus what free SOL earns when lent. Read-only comparison; Latch executes on Phoenix only.
// Parsers take each venue's public JSON and return a yearly percent, or null when it cannot be read.

const HOURS_PER_YEAR = 8760;
const round1 = (n: number) => Math.round(n * 10) / 10;

function num(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(n) ? n : null;
}

// Pacifica: GET /api/v1/info, entries with symbol "SOL"; funding_rate is a decimal per hour, positive pays shorts.
export function pacificaYearly(json: unknown): number | null {
  const list = Array.isArray(json) ? json : Array.isArray((json as { data?: unknown })?.data) ? (json as { data: unknown[] }).data : [];
  const sol = list.find((e) => (e as { symbol?: string })?.symbol === "SOL") as { funding_rate?: unknown } | undefined;
  const rate = num(sol?.funding_rate);
  return rate === null ? null : round1(rate * HOURS_PER_YEAR * 100);
}

// Backpack: GET /api/v1/fundingRates?symbol=SOL_USDC_PERP, [{ fundingRate }] hourly decimals; average them.
export function backpackYearly(json: unknown): number | null {
  if (!Array.isArray(json) || json.length === 0) return null;
  const rates = json.map((e) => num((e as { fundingRate?: unknown }).fundingRate)).filter((n): n is number => n !== null);
  if (rates.length === 0) return null;
  return round1((rates.reduce((a, b) => a + b, 0) / rates.length) * HOURS_PER_YEAR * 100);
}

// Jupiter Perps: shorts never receive funding there, they pay an hourly borrow fee (percent per hour).
export function jupiterPerpsYearly(json: unknown): number | null {
  const rate = num((json as { shortBorrowRatePercent?: unknown })?.shortBorrowRatePercent);
  return rate === null ? null : round1(-rate * HOURS_PER_YEAR);
}

// Kamino: reserves metrics, supplyApy as a decimal for the SOL reserve.
export function kaminoSolSupply(json: unknown, solReserve: string): number | null {
  if (!Array.isArray(json)) return null;
  const sol = json.find((r) => (r as { reserve?: string })?.reserve === solReserve) as { supplyApy?: unknown } | undefined;
  const apy = num(sol?.supplyApy);
  return apy === null ? null : round1(apy * 100);
}

// Jupiter Lend: earn tokens, totalRate in basis points for wrapped SOL.
export function jupiterLendSolSupply(json: unknown, solMint: string): number | null {
  const list = Array.isArray(json) ? json : [];
  const sol = list.find((t) => {
    const token = t as { assetAddress?: string; asset?: { address?: string } };
    return token.assetAddress === solMint || token.asset?.address === solMint;
  }) as { totalRate?: unknown } | undefined;
  const bps = num(sol?.totalRate);
  return bps === null ? null : round1(bps / 100);
}

export interface VenueRow {
  id: string;
  name: string;
  yearlyPercent: number | null;
  note: string;
  used: boolean;
}
