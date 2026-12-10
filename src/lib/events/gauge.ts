// The SOL Fear Gauge: the market's whole forecast for where SOL closes, read from one Kalshi event's
// ladder of "SOL at or above $K at the close" markets. Each quoted strike gives the chance SOL closes
// below it; together they make one curve. Pure functions over untrusted JSON: nothing here throws.

import { MIN_SOL_LEAD_MS, SOL_SERIES, marketUrl, quoteOf, solEventTickers } from "./kalshi";

// An event this close to its close mostly says where SOL is now, not where traders think it will
// end up, so the gauge reads the next one instead.
export const GAUGE_LEAD_MS = 2 * 3_600_000;
// A curve needs at least this many strikes to say anything about shape.
const MIN_POINTS = 2;
// Kalshi closes its daily SOL markets at 5pm New York time, so "today" means New York's today.
const MARKET_TIME_ZONE = "America/New_York";

// The venues whose SOL ladders make up the gauge.
export type GaugeSource = "Kalshi" | "Polymarket";

export interface GaugePoint {
  // The price in question, in micro-USD.
  strikeMicroUsd: bigint;
  // Chance SOL closes below the strike, in percent with one decimal (12.5 is 12.5%).
  belowPercent: number;
}

export interface Ladder {
  ticker: string;
  closesAt: string;
  url: string;
  // Ascending by strike, with belowPercent never falling as the strike rises.
  points: GaugePoint[];
}

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOpen(market: Raw): boolean {
  return market.status === undefined || market.status === "active" || market.status === "open";
}

// Events to try for the gauge, soonest first, skipping any that close within GAUGE_LEAD_MS. When
// today's event gets too close to its close, the gauge rolls over to the next one.
export function gaugeEventTickers(eventsJson: unknown, now: number): string[] {
  return solEventTickers(eventsJson, now + GAUGE_LEAD_MS - MIN_SOL_LEAD_MS);
}

// Pool adjacent violators: the closest non-increasing sequence to `values` (least squares, equal
// weights). Quotes are noisy, and a chance of closing above $60 lower than above $61 is nonsense.
export function nonIncreasing(values: readonly number[]): number[] {
  const blocks: { sum: number; count: number }[] = [];
  for (const value of values) {
    blocks.push({ sum: value, count: 1 });
    while (blocks.length > 1) {
      const last = blocks[blocks.length - 1];
      const prev = blocks[blocks.length - 2];
      if (prev.sum / prev.count >= last.sum / last.count) break;
      prev.sum += last.sum;
      prev.count += last.count;
      blocks.pop();
    }
  }
  return blocks.flatMap((block) => new Array<number>(block.count).fill(block.sum / block.count));
}

// The ladder of one KXSOLD event: every open "greater" market with a two-sided quote, as the chance
// of closing below each strike. Null when fewer than two strikes are quoted.
export function readLadder(marketsJson: unknown, now: number): Ladder | null {
  const markets = isRecord(marketsJson) && Array.isArray(marketsJson.markets) ? marketsJson.markets.filter(isRecord) : [];
  // Mid prices of "yes" (at or above the strike) in basis points, by strike. A repeated strike is
  // averaged rather than counted twice.
  const byStrike = new Map<bigint, { sum: number; count: number }>();
  let first: Raw | null = null;
  for (const market of markets) {
    if (!isOpen(market) || market.strike_type !== "greater") continue;
    const strike = market.floor_strike;
    const closesAt = market.close_time;
    if (typeof strike !== "number" || !Number.isFinite(strike) || strike <= 0) continue;
    if (typeof closesAt !== "string" || !(Date.parse(closesAt) > now) || typeof market.ticker !== "string") continue;
    // Every market of one event closes together; one that does not is not part of this ladder.
    if (first && first.close_time !== closesAt) continue;
    const quote = quoteOf(market);
    if (!quote) continue;
    first ??= market;
    // Kalshi writes "$73 or above" as a floor of 72.9999. Rounded to the cent it reads as $73.
    const strikeMicroUsd = BigInt(Math.round(strike * 100)) * 10_000n;
    const entry = byStrike.get(strikeMicroUsd) ?? { sum: 0, count: 0 };
    entry.sum += quote.midBps;
    entry.count += 1;
    byStrike.set(strikeMicroUsd, entry);
  }
  if (!first || byStrike.size < MIN_POINTS) return null;
  const strikes = [...byStrike.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const above = nonIncreasing(strikes.map((k) => byStrike.get(k)!.sum / byStrike.get(k)!.count));
  const event = typeof first.event_ticker === "string" ? first.event_ticker : (first.ticker as string).replace(/-T[\d.]+$/, "");
  return {
    ticker: event,
    closesAt: first.close_time as string,
    url: marketUrl(first, SOL_SERIES),
    points: strikes.map((strikeMicroUsd, i) => ({ strikeMicroUsd, belowPercent: belowPercent(above[i]) })),
  };
}

function belowPercent(aboveBps: number): number {
  return Math.min(100, Math.max(0, Math.round((10_000 - aboveBps) / 10) / 10));
}

// "$55" or "$55.50".
export function strikeText(microUsd: bigint): string {
  const cents = (microUsd + 5_000n) / 10_000n;
  const whole = (cents / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const rest = cents % 100n;
  return rest === 0n ? `$${whole}` : `$${whole}.${rest.toString().padStart(2, "0")}`;
}

// Whole percent for a sentence, with the ends spelled out so a 0.4% never reads as "0%".
export function chanceText(percent: number): string {
  if (percent < 1) return "less than 1%";
  if (percent > 99) return "more than 99%";
  return `${Math.round(percent)}%`;
}

function marketDay(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: MARKET_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
}

// "today", "tomorrow" or "on Dec 11", by the calendar in New York, where the markets settle.
export function closeDayText(closesAt: string, now: number): string {
  const at = Date.parse(closesAt);
  if (marketDay(at) === marketDay(now)) return "today";
  // Noon tomorrow is tomorrow even on a 23 or 25 hour day.
  const [y, m, d] = marketDay(now).split("-").map(Number);
  if (marketDay(at) === marketDay(Date.UTC(y, m - 1, d + 1, 17))) return "tomorrow";
  return `on ${new Intl.DateTimeFormat("en-US", { timeZone: MARKET_TIME_ZONE, month: "short", day: "numeric" }).format(at)}`;
}

// How far below the price a fall starts to feel like news: the headline leads with the nearest
// strike under the price whose chance is at most this.
const HEADLINE_LEAD_PERCENT = 25;

// The gauge in one plain sentence: "Traders see a 12% chance SOL closes below $55 today, 3% below
// $50." It names a strike under the price that is a real fall, then the deepest strike quoted if it
// says something new. Without a price, or with no strike under it, it names the strike nearest even.
export function gaugeHeadline(points: readonly GaugePoint[], priceMicroUsd: bigint | null, day: string): string | null {
  if (!points.length) return null;
  const under = priceMicroUsd && priceMicroUsd > 0n ? points.filter((p) => p.strikeMicroUsd < priceMicroUsd).reverse() : [];
  if (!under.length) {
    const even = points.reduce((best, p) => (Math.abs(p.belowPercent - 50) < Math.abs(best.belowPercent - 50) ? p : best));
    return `Traders see ${aChance(even.belowPercent)} SOL closes below ${strikeText(even.strikeMicroUsd)} ${day}.`;
  }
  const lead = under.find((p) => p.belowPercent <= HEADLINE_LEAD_PERCENT) ?? under[under.length - 1];
  const deepest = under[under.length - 1];
  const sentence = `Traders see ${aChance(lead.belowPercent)} SOL closes below ${strikeText(lead.strikeMicroUsd)} ${day}`;
  if (deepest === lead || chanceText(deepest.belowPercent) === chanceText(lead.belowPercent)) return `${sentence}.`;
  return `${sentence}, ${chanceText(deepest.belowPercent)} below ${strikeText(deepest.strikeMicroUsd)}.`;
}

// "a 12% chance", "an 8% chance", "less than a 1% chance": the article follows how the number is said.
function aChance(percent: number): string {
  if (percent < 1) return "less than a 1% chance";
  if (percent > 99) return "more than a 99% chance";
  const text = chanceText(percent);
  return `${/^(8|11|18|8\d)%$/.test(text) ? "an" : "a"} ${text} chance`;
}
