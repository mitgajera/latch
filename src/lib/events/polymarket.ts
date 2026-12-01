// A reader for Polymarket's public Gamma API (no key). Like the Kalshi readers, every input is
// untrusted JSON: shapes are checked and anything unexpected reads as "no odds".

import type { MarketEvent } from "./calendar";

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
