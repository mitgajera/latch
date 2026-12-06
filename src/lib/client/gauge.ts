// The /api/gauge answer as it arrives over JSON: bigints are strings.

export interface GaugePointJson {
  strikeMicroUsd: string;
  belowPercent: number;
}

export type GaugeJson =
  | { available: false }
  | { available: true; price: string | null; closesAt: string; ticker: string; url: string; points: GaugePointJson[]; headline: string };

const UNAVAILABLE: GaugeJson = { available: false };
const MICRO_USD = /^[1-9]\d{0,15}$/;

function isPoint(value: unknown): value is GaugePointJson {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.strikeMicroUsd === "string" &&
    MICRO_USD.test(v.strikeMicroUsd) &&
    typeof v.belowPercent === "number" &&
    Number.isFinite(v.belowPercent) &&
    v.belowPercent >= 0 &&
    v.belowPercent <= 100
  );
}

// Never throws: anything but a well-formed answer reads as "no gauge". Points must rise in strike
// and never fall in chance, as the server sends them, so the chart can trust its own order.
export function parseGauge(data: unknown): GaugeJson {
  if (typeof data !== "object" || data === null) return UNAVAILABLE;
  const v = data as Record<string, unknown>;
  if (v.available !== true) return UNAVAILABLE;
  if (typeof v.closesAt !== "string" || !Number.isFinite(Date.parse(v.closesAt))) return UNAVAILABLE;
  if (typeof v.ticker !== "string" || typeof v.headline !== "string" || !v.headline) return UNAVAILABLE;
  if (typeof v.url !== "string" || !v.url.startsWith("https://kalshi.com/")) return UNAVAILABLE;
  if (v.price !== null && (typeof v.price !== "string" || !MICRO_USD.test(v.price))) return UNAVAILABLE;
  if (!Array.isArray(v.points) || v.points.length < 2 || !v.points.every(isPoint)) return UNAVAILABLE;
  const points = v.points as GaugePointJson[];
  for (let i = 1; i < points.length; i++) {
    if (BigInt(points[i].strikeMicroUsd) <= BigInt(points[i - 1].strikeMicroUsd)) return UNAVAILABLE;
    if (points[i].belowPercent < points[i - 1].belowPercent) return UNAVAILABLE;
  }
  return { available: true, price: v.price, closesAt: v.closesAt, ticker: v.ticker, url: v.url, points, headline: v.headline };
}

export async function fetchGauge(signal?: AbortSignal): Promise<GaugeJson> {
  try {
    const response = await fetch("/api/gauge", { signal });
    if (!response.ok) return UNAVAILABLE;
    return parseGauge(await response.json());
  } catch {
    return UNAVAILABLE;
  }
}
