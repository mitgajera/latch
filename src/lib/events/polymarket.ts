// A reader for Polymarket's public Gamma API (no key). Like the Kalshi readers, every input is
// untrusted JSON: shapes are checked and anything unexpected reads as "no odds".

import type { MarketEvent } from "./calendar";
import { nonIncreasing, type Ladder } from "./gauge";

export const POLYMARKET_API = "https://gamma-api.polymarket.com";

export interface PolymarketOdds {
  // Words that complete "a 92% chance on ...", matching the Kalshi wording.
  outcome: string;
  probabilityPercent: number;
  source: "Polymarket";
  url: string;
}

type Raw = Record<string, unknown>;

const DAY = 86_400_000;
// A Polymarket Fed event ends on or near the decision day.
const MATCH_WINDOW_MS = 4 * DAY;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Gamma sends some arrays as JSON text, for example outcomes: "[\"Yes\", \"No\"]".
function stringList(value: unknown): string[] | null {
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return Array.isArray(parsed) && parsed.every((item) => typeof item === "string") ? (parsed as string[]) : null;
}

function events(json: unknown): Raw[] {
  const list = Array.isArray(json) ? json : isRecord(json) && Array.isArray(json.data) ? json.data : [];
  return (list as unknown[]).filter(isRecord);
}

// Plain words for a Fed outcome label such as "No change", "25 bps decrease" or "50+ bps increase".
export function fedOutcomeWords(label: string): string | null {
  if (/\b(no change|unchanged|hold|pause)\b/i.test(label)) return "rates staying the same";
  const sizeMatch = label.match(/(\d+)\s*(\+)?\s*bps?\b/i);
  const cut = /\b(decrease[sd]?|cuts?)\b/i.test(label);
  const rise = /\b(increase[sd]?|hikes?|raises?)\b/i.test(label);
  if (!sizeMatch || cut === rise) return null;
  const size = Number(sizeMatch[1]);
  const more = Boolean(sizeMatch[2]) || size > 25;
  if (size < 25) return null;
  if (cut) return more ? "a rate cut of more than 0.25 points" : "a 0.25 point rate cut";
  return more ? "a rate rise of more than 0.25 points" : "a 0.25 point rate rise";
}

function yesPrice(market: Raw): number | null {
  const outcomes = stringList(market.outcomes);
  const prices = stringList(market.outcomePrices);
  if (!outcomes || !prices || outcomes.length !== prices.length) return null;
  const index = outcomes.findIndex((outcome) => outcome.toLowerCase() === "yes");
  if (index < 0 || !/^(0(\.\d+)?|1(\.0+)?)$/.test(prices[index])) return null;
  return Number(prices[index]);
}

// The likeliest outcome of Polymarket's market on this Fed decision, when traders favour it.
export function readPolymarketFed(eventsJson: unknown, event: MarketEvent): PolymarketOdds | null {
  if (event.kind !== "rates") return null;
  const match = events(eventsJson).find((candidate) => {
    const end = typeof candidate.endDate === "string" ? Date.parse(candidate.endDate) : NaN;
    const title = typeof candidate.title === "string" ? candidate.title : "";
    return /\bfed\b/i.test(title) && Number.isFinite(end) && Math.abs(end - event.at) <= MATCH_WINDOW_MS;
  });
  if (!match || typeof match.slug !== "string" || !/^[a-z0-9-]+$/.test(match.slug) || !Array.isArray(match.markets)) return null;

  let best: { outcome: string; price: number } | null = null;
  for (const market of (match.markets as unknown[]).filter(isRecord)) {
    if (market.closed === true || market.active === false) continue;
    const label = typeof market.groupItemTitle === "string" && market.groupItemTitle ? market.groupItemTitle : market.question;
    const outcome = typeof label === "string" ? fedOutcomeWords(label) : null;
    const price = yesPrice(market);
    if (!outcome || price === null || (best && price <= best.price)) continue;
    best = { outcome, price };
  }
  if (!best || best.price < 0.5) return null;
  return {
    outcome: best.outcome,
    probabilityPercent: Math.min(99, Math.max(1, Math.round(best.price * 100))),
    source: "Polymarket",
    url: `https://polymarket.com/event/${match.slug}`,
  };
}

// Polymarket's daily SOL ladder: one "Solana above ___ on <date>?" event per day, closing at noon New
// York time, with one "above $K" market per strike. Its slug names the New York date.
const SOL_LADDER_PREFIX = "solana-above-on-";
const LADDER_TIME_ZONE = "America/New_York";
// Wider than this and a quote says little about where traders actually stand.
const MAX_SPREAD = 0.15;
const MIN_POINTS = 2;

// The slugs of the daily SOL ladders for New York's today and the `days` - 1 days after it.
export function solLadderSlugs(now: number, days = 3): string[] {
  const today = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: LADDER_TIME_ZONE, year: "numeric", month: "numeric", day: "numeric" })
      .formatToParts(now)
      .map((p) => [p.type, Number(p.value)]),
  );
  const month = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" });
  // Whole calendar days from New York's date, so a 23 or 25 hour day never skips or repeats one.
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day + i));
    return `${SOL_LADDER_PREFIX}${month.format(day).toLowerCase()}-${day.getUTCDate()}-${day.getUTCFullYear()}`;
  });
}

function price(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
}

// Mid of the best bid and ask for "yes", when both sides are quoted and the spread is tight.
function yesMid(market: Raw): number | null {
  const bid = price(market.bestBid);
  const ask = price(market.bestAsk);
  if (bid === null || ask === null || bid <= 0 || ask >= 1 || ask < bid || ask - bid > MAX_SPREAD) return null;
  return (bid + ask) / 2;
}

// "Will the price of Solana be above $62.50 on December 11?" gives 62500000 micro-USD.
function strikeOf(market: Raw): bigint | null {
  const match = typeof market.question === "string" ? market.question.match(/\babove \$(\d{1,6}(?:,\d{3})*(?:\.\d{1,2})?)\b/i) : null;
  if (!match) return null;
  const [whole, cents = ""] = match[1].replace(/,/g, "").split(".");
  const micro = BigInt(whole) * 1_000_000n + BigInt(cents.padEnd(2, "0")) * 10_000n;
  return micro > 0n ? micro : null;
}

// The soonest daily SOL ladder that closes at least `leadMs` after now, as the chance SOL closes below
// each quoted strike. Null when no open ladder has two strikes with a two-sided quote.
export function readPolymarketSolLadder(eventsJson: unknown, now: number, leadMs: number): Ladder | null {
  const candidates = events(eventsJson)
    .map((event) => ({ event, at: typeof event.endDate === "string" ? Date.parse(event.endDate) : NaN }))
    .filter(
      ({ event, at }) =>
        typeof event.slug === "string" &&
        event.slug.startsWith(SOL_LADDER_PREFIX) &&
        /^[a-z0-9-]+$/.test(event.slug) &&
        event.closed !== true &&
        Number.isFinite(at) &&
        at - now >= leadMs &&
        Array.isArray(event.markets),
    )
    .sort((a, b) => a.at - b.at);
  for (const { event, at } of candidates) {
    const byStrike = new Map<bigint, { sum: number; count: number }>();
    for (const market of (event.markets as unknown[]).filter(isRecord)) {
      if (market.closed === true || market.active === false || market.acceptingOrders === false) continue;
      const strike = strikeOf(market);
      const mid = yesMid(market);
      if (strike === null || mid === null) continue;
      const entry = byStrike.get(strike) ?? { sum: 0, count: 0 };
      entry.sum += mid;
      entry.count += 1;
      byStrike.set(strike, entry);
    }
    if (byStrike.size < MIN_POINTS) continue;
    const strikes = [...byStrike.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const above = nonIncreasing(strikes.map((k) => byStrike.get(k)!.sum / byStrike.get(k)!.count));
    return {
      ticker: event.slug as string,
      closesAt: new Date(at).toISOString(),
      url: `https://polymarket.com/event/${event.slug}`,
      points: strikes.map((strikeMicroUsd, i) => ({
        strikeMicroUsd,
        belowPercent: Math.min(100, Math.max(0, Math.round((1 - above[i]) * 1000) / 10)),
      })),
    };
  }
  return null;
}
