import { inflationMonth, recentEvents, upcomingEvents, type MarketEvent } from "@/lib/events/calendar";
import { readCpiResult, readFedResult, type EventResult } from "@/lib/events/kalshi";
import { POLYMARKET_API, readPolymarketFed, type PolymarketOdds } from "@/lib/events/polymarket";
import { readWorldFed, type WorldOdds } from "@/lib/events/world";
import { fedStatements, parseFeed, pickHeadlines, type FeedItem, type Headline } from "@/lib/events/rss";
import { kalshi } from "./kalshi-client";
import { worldFedQuotes } from "./world-client";

// The context around the big announcements, from public sources with no keys: news headlines, the
// Fed's own statements, what past announcements turned out to be (Kalshi's settled markets) and
// Polymarket's and World's odds. Every source is optional. One that fails or times out is left out on its own.

const BRIEFING_TTL_MS = 10 * 60_000;
const FETCH_TIMEOUT_MS = 5_000;
const MAX_FEED_BYTES = 2_000_000;
const DAY = 86_400_000;
const LOOKBACK_MS = 90 * DAY;

const NEWS_FEEDS = [
  { source: "CoinDesk", url: "https://www.coindesk.com/arc/outboundfeeds/rss/" },
  { source: "Cointelegraph", url: "https://cointelegraph.com/rss" },
  { source: "Decrypt", url: "https://decrypt.co/feed" },
  { source: "The Block", url: "https://www.theblock.co/rss.xml" },
];
const FED_FEED = { source: "Federal Reserve", url: "https://www.federalreserve.gov/feeds/press_monetary.xml" };

export interface Briefing {
  headlines: Headline[];
  outcomes: ({ eventId: string } & EventResult)[];
  statements: { eventId: string; url: string }[];
  polymarket: ({ eventId: string } & PolymarketOdds)[];
  world: ({ eventId: string } & WorldOdds)[];
}

const EMPTY: Briefing = { headlines: [], outcomes: [], statements: [], polymarket: [], world: [] };

let cached: { briefing: Briefing; at: number } | null = null;
let loading: Promise<Briefing> | null = null;

async function feed({ source, url }: { source: string; url: string }): Promise<FeedItem[]> {
  const response = await fetch(url, {
    headers: { accept: "application/rss+xml, application/xml, text/xml", "user-agent": "Latch/1.0 (news reader)" },
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${source} feed answered ${response.status}`);
  const text = await response.text();
  return parseFeed(text.length > MAX_FEED_BYTES ? text.slice(0, MAX_FEED_BYTES) : text, source);
}

async function polymarketFedEvents(): Promise<unknown> {
  const params = new URLSearchParams({ closed: "false", tag_slug: "fed", limit: "50" });
  const response = await fetch(`${POLYMARKET_API}/events?${params}`, {
    headers: { accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Polymarket answered ${response.status}`);
  return response.json();
}

async function outcome(event: MarketEvent): Promise<({ eventId: string } & EventResult) | null> {
  const markets = await kalshi("/markets", { event_ticker: event.kalshiEvent, limit: "100" });
  const month = inflationMonth(event);
  const result = event.kind === "rates" ? readFedResult(markets) : month ? readCpiResult(markets, month) : null;
  return result ? { eventId: event.id, ...result } : null;
}

function fulfilled<T>(result: PromiseSettledResult<T>): T | null {
  return result.status === "fulfilled" ? result.value : null;
}

async function loadBriefing(): Promise<Briefing> {
  const now = Date.now();
  const past = recentEvents(now, LOOKBACK_MS);
  const upcomingRates = upcomingEvents(now).filter((event) => event.kind === "rates");

  const [newsResults, fedResult, outcomeResults, polymarketResult, worldResult] = await Promise.all([
    Promise.allSettled(NEWS_FEEDS.map(feed)),
    Promise.allSettled([feed(FED_FEED)]).then(([result]) => result),
    Promise.allSettled(past.map(outcome)),
    Promise.allSettled([polymarketFedEvents()]).then(([result]) => result),
    Promise.allSettled([worldFedQuotes()]).then(([result]) => result),
  ]);

  const fedItems = fulfilled(fedResult) ?? [];
  const newsItems = newsResults.flatMap((result) => fulfilled(result) ?? []);
  const polymarketEvents = fulfilled(polymarketResult);
  const worldQuotes = fulfilled(worldResult) ?? [];

  const failures = [...newsResults, fedResult, ...outcomeResults, polymarketResult, worldResult].filter((result) => result.status === "rejected");
  if (failures.length) console.warn(`Briefing: ${failures.length} source(s) failed`, (failures[0] as PromiseRejectedResult).reason);

  return {
    headlines: pickHeadlines([...newsItems, ...fedItems], now),
    outcomes: outcomeResults.flatMap((result) => fulfilled(result) ?? []),
    statements: fedStatements(fedItems, past),
    polymarket: polymarketEvents
      ? upcomingRates.flatMap((event) => {
          const odds = readPolymarketFed(polymarketEvents, event);
          return odds ? [{ eventId: event.id, ...odds }] : [];
        })
      : [],
    world: upcomingRates.flatMap((event) => {
      const odds = readWorldFed(worldQuotes, event, now);
      return odds ? [{ eventId: event.id, ...odds }] : [];
    }),
  };
}

export async function marketBriefing(): Promise<Briefing> {
  if (cached && Date.now() - cached.at <= BRIEFING_TTL_MS) return cached.briefing;
  if (!loading) {
    loading = loadBriefing()
      .catch((): Briefing => EMPTY)
      .then((briefing) => {
        cached = { briefing, at: Date.now() };
        return briefing;
      })
      .finally(() => {
        loading = null;
      });
  }
  return loading;
}
