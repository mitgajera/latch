// A small reader for RSS 2.0 news feeds. Feeds are untrusted text: titles are stripped of markup and
// capped, links must be plain http(s) URLs, and anything malformed is skipped rather than thrown on.

import type { MarketEvent } from "./calendar";

export interface FeedItem {
  title: string;
  url: string;
  publishedAt: number;
  source: string;
}

export type Topic = "Fed" | "Inflation" | "Solana" | "Markets";

export interface Headline extends FeedItem {
  topic: Topic;
}

const MAX_TITLE = 200;
const HOUR = 3_600_000;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const point = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

function tag(xml: string, name: string): string | null {
  const match = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  if (!match) return null;
  const raw = match[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1");
  return decode(raw.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function safeUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function parseFeed(xml: string, source: string): FeedItem[] {
  const items: FeedItem[] = [];
  for (const [block] of xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const title = tag(block, "title");
    const url = safeUrl(tag(block, "link")) ?? safeUrl(tag(block, "guid"));
    const publishedAt = Date.parse(tag(block, "pubDate") ?? "");
    if (!title || !url || !Number.isFinite(publishedAt)) continue;
    items.push({ title: title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1).trimEnd()}…` : title, url, publishedAt, source });
  }
  return items;
}

const TOPICS: [Topic, RegExp][] = [
  ["Fed", /\b(fed|fomc|federal reserve|federal open market committee|powell|interest rates?|rate (cut|cuts|hike|hikes|decision))\b/i],
  ["Inflation", /\b(inflation|cpi|consumer prices?)\b/i],
  // "SOL" only in capitals, so words like "sol" in other languages or names do not match.
  ["Solana", /\bsolana\b/i],
  ["Solana", /\bSOL\b/],
  // Broad market moves, used only to fill the list after the topics above.
  ["Markets", /\b(bitcoin|btc|ether|ethereum|crypto market|crypto prices?|etfs?|stablecoins?|stocks?|treasur(y|ies)|dollar|recession|jobs report|payrolls|tariffs?)\b/i],
];

export function topicOf(title: string): Topic | null {
  return TOPICS.find(([, pattern]) => pattern.test(title))?.[0] ?? null;
}

// The newest relevant headlines: Fed, inflation and Solana stories first, then broad market stories to
// fill the list, with at most `perSource` from any one feed so no single outlet fills it. Shown newest first.
export function pickHeadlines(
  items: readonly FeedItem[],
  now: number,
  { limit = 6, perSource = 2, maxAgeMs = 72 * HOUR }: { limit?: number; perSource?: number; maxAgeMs?: number } = {},
): Headline[] {
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  const picked: Headline[] = [];
  const recent = items
    .filter((item) => item.publishedAt <= now + HOUR && now - item.publishedAt <= maxAgeMs)
    .sort((a, b) => b.publishedAt - a.publishedAt)
    .map((item) => ({ ...item, topic: topicOf(item.title) }))
    .filter((item): item is Headline => item.topic !== null);
  const passes = [recent.filter((item) => item.topic !== "Markets"), recent.filter((item) => item.topic === "Markets")];
  for (const pass of passes) {
    for (const item of pass) {
      if (picked.length >= limit) break;
      const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      if (seen.has(key) || (counts.get(item.source) ?? 0) >= perSource) continue;
      seen.add(key);
      counts.set(item.source, (counts.get(item.source) ?? 0) + 1);
      picked.push(item);
    }
  }
  return picked.sort((a, b) => b.publishedAt - a.publishedAt);
}

// The Fed's own statement for each rate decision, matched from its monetary policy press releases.
export function fedStatements(items: readonly FeedItem[], events: readonly MarketEvent[]): { eventId: string; url: string }[] {
  return events.flatMap((event) => {
    if (event.kind !== "rates") return [];
    const statement = items.find(
      (item) => /\bFOMC statement\b/i.test(item.title) && Math.abs(item.publishedAt - event.at) <= 12 * HOUR,
    );
    return statement ? [{ eventId: event.id, url: statement.url }] : [];
  });
}
