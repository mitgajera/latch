// The /api/odds answer as it arrives over JSON: bigints are strings.

export interface SolOddsJson {
  strikeMicroUsd: string;
  probabilityPercent: number;
  closesAt: string;
  ticker: string;
  source: "Kalshi";
  url: string;
}

export interface EventOddsJson {
  eventId: string;
  outcome: string;
  probabilityPercent: number;
  ticker: string;
  source: "Kalshi";
  url: string;
}

export type OddsJson = { available: false } | { available: true; sol: SolOddsJson | null; events: EventOddsJson[] };

const UNAVAILABLE: OddsJson = { available: false };

// Never throws: anything but a well-formed answer reads as "no odds".
export async function fetchOdds(signal?: AbortSignal): Promise<OddsJson> {
  try {
    const response = await fetch("/api/odds", { signal });
    if (!response.ok) return UNAVAILABLE;
    const data: unknown = await response.json();
    if (typeof data !== "object" || data === null || (data as { available?: unknown }).available !== true) return UNAVAILABLE;
    const { sol, events } = data as { sol?: unknown; events?: unknown };
    return {
      available: true,
      sol: isSolOdds(sol) ? sol : null,
      events: Array.isArray(events) ? events.filter(isEventOdds) : [],
    };
  } catch {
    return UNAVAILABLE;
  }
}

function isPercent(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100;
}

function isKalshiUrl(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("https://kalshi.com/");
}

function isSolOdds(value: unknown): value is SolOddsJson {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.strikeMicroUsd === "string" &&
    /^[1-9]\d*$/.test(v.strikeMicroUsd) &&
    isPercent(v.probabilityPercent) &&
    typeof v.closesAt === "string" &&
    Number.isFinite(Date.parse(v.closesAt)) &&
    typeof v.ticker === "string" &&
    isKalshiUrl(v.url)
  );
}

function isEventOdds(value: unknown): value is EventOddsJson {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.eventId === "string" && typeof v.outcome === "string" && isPercent(v.probabilityPercent) && typeof v.ticker === "string" && isKalshiUrl(v.url);
}

// "a 43% chance" / "an 81% chance" / "an 8% chance" / "an 11% chance" / "an 18% chance".
export function chance(percent: number): string {
  const spoken = String(percent);
  const an = spoken.startsWith("8") || percent === 11 || percent === 18;
  return `${an ? "an" : "a"} ${percent}% chance`;
}
