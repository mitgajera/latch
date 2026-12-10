// The /api/gauge answer as it arrives over JSON: bigints are strings.

import type { GaugeSource } from "@/lib/events/gauge";

export type { GaugeSource };

export interface GaugePointJson {
  strikeMicroUsd: string;
  belowPercent: number;
}

export interface GaugeLadderJson {
  source: GaugeSource;
  closesAt: string;
  ticker: string;
  url: string;
  points: GaugePointJson[];
}

export type GaugeJson =
  | { available: false }
  | ({ available: true; price: string | null; headline: string; ladders: GaugeLadderJson[] } & GaugeLadderJson);

const UNAVAILABLE: GaugeJson = { available: false };
const MICRO_USD = /^[1-9]\d{0,15}$/;
const SITES: Record<GaugeSource, string> = { Kalshi: "https://kalshi.com/", Polymarket: "https://polymarket.com/" };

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

// Points must rise in strike and never fall in chance, as the server sends them, so the chart can
// trust its own order.
function parseLadder(value: unknown): GaugeLadderJson | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const source = v.source === undefined ? "Kalshi" : v.source;
  if (source !== "Kalshi" && source !== "Polymarket") return null;
  if (typeof v.closesAt !== "string" || !Number.isFinite(Date.parse(v.closesAt))) return null;
  if (typeof v.ticker !== "string" || typeof v.url !== "string" || !v.url.startsWith(SITES[source])) return null;
  if (!Array.isArray(v.points) || v.points.length < 2 || !v.points.every(isPoint)) return null;
  const points = v.points as GaugePointJson[];
  for (let i = 1; i < points.length; i++) {
    if (BigInt(points[i].strikeMicroUsd) <= BigInt(points[i - 1].strikeMicroUsd)) return null;
    if (points[i].belowPercent < points[i - 1].belowPercent) return null;
  }
  return { source, closesAt: v.closesAt, ticker: v.ticker, url: v.url, points };
}

// Never throws: anything but a well-formed answer reads as "no gauge". A malformed extra ladder is
// dropped on its own.
export function parseGauge(data: unknown): GaugeJson {
  if (typeof data !== "object" || data === null) return UNAVAILABLE;
  const v = data as Record<string, unknown>;
  if (v.available !== true || typeof v.headline !== "string" || !v.headline) return UNAVAILABLE;
  if (v.price !== null && (typeof v.price !== "string" || !MICRO_USD.test(v.price))) return UNAVAILABLE;
  const primary = parseLadder(v);
  if (!primary) return UNAVAILABLE;
  const others = (Array.isArray(v.ladders) ? v.ladders : []).flatMap((ladder) => parseLadder(ladder) ?? []);
  const ladders = others.some((ladder) => ladder.source === primary.source) ? others : [primary, ...others];
  return { available: true, price: v.price, headline: v.headline, ...primary, ladders };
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

export interface DropChance {
  // Chance SOL closes below the line, in percent.
  percent: number;
  // True when the line sits under every quoted strike, so the chance is at most `percent`.
  atMost: boolean;
  // The line, in micro-USD.
  lineMicroUsd: bigint;
  source: GaugeSource;
  closesAt: string;
  url: string;
}

// The chance SOL closes below `targetUsd`, read off a ladder between the two nearest strikes. Null
// when the target sits outside the strikes the ladder quotes.
export function chanceBelow(points: readonly GaugePointJson[], targetUsd: number): number | null {
  const xs = points.map((p) => ({ x: Number(p.strikeMicroUsd) / 1e6, y: p.belowPercent })).sort((a, b) => a.x - b.x);
  if (xs.length < 2 || targetUsd < xs[0].x || targetUsd > xs[xs.length - 1].x) return null;
  const upper = xs.findIndex((p) => p.x >= targetUsd);
  const a = xs[Math.max(0, upper - 1)];
  const b = xs[upper];
  return b.x === a.x ? b.y : a.y + ((targetUsd - a.x) / (b.x - a.x)) * (b.y - a.y);
}

// The chance SOL closes more than `dropShare` under `priceMicroUsd`, from the first live ladder that
// quotes that low. When none does, the lowest strike quoted gives an upper bound, so a deep fall the
// markets barely price still reads as a live "under X%" rather than nothing.
export function dropChance(gauge: GaugeJson, priceMicroUsd: bigint, dropShare: number, now: number): DropChance | null {
  if (!gauge.available || priceMicroUsd <= 0n) return null;
  const live = gauge.ladders.filter((ladder) => Date.parse(ladder.closesAt) > now);
  const lineMicroUsd = (priceMicroUsd * BigInt(Math.round((1 - dropShare) * 10_000))) / 10_000n;
  const targetUsd = Number(lineMicroUsd) / 1e6;
  for (const ladder of live) {
    const percent = chanceBelow(ladder.points, targetUsd);
    if (percent !== null) return { percent, atMost: false, lineMicroUsd, source: ladder.source, closesAt: ladder.closesAt, url: ladder.url };
  }
  const bounds = live.flatMap((ladder) => {
    const lowest = ladder.points[0];
    return lowest && Number(lowest.strikeMicroUsd) / 1e6 > targetUsd ? [{ ladder, percent: lowest.belowPercent }] : [];
  });
  const tightest = bounds.sort((a, b) => a.percent - b.percent)[0];
  if (!tightest) return null;
  const { ladder, percent } = tightest;
  return { percent, atMost: true, lineMicroUsd, source: ladder.source, closesAt: ladder.closesAt, url: ladder.url };
}

// "12%", "<1%" or, for an upper bound, "<6%".
export function dropPercentText(chance: Pick<DropChance, "percent" | "atMost">): string {
  if (chance.atMost) return `<${Math.max(1, Math.ceil(chance.percent))}%`;
  if (chance.percent < 1) return "<1%";
  if (chance.percent > 99) return ">99%";
  return `${Math.round(chance.percent)}%`;
}
