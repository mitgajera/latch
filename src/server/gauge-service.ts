import { GAUGE_LEAD_MS, closeDayText, gaugeEventTickers, gaugeHeadline, readLadder, type GaugePoint, type GaugeSource, type Ladder } from "@/lib/events/gauge";
import { SOL_SERIES } from "@/lib/events/kalshi";
import { POLYMARKET_API, readPolymarketSolLadder, solLadderSlugs } from "@/lib/events/polymarket";
import { cachedKalshi, currentPrice } from "./odds-service";

// The SOL Fear Gauge, read from Kalshi's and Polymarket's public market data with no key. Like the
// odds, it is only information: every failure becomes { available: false } and the page hides the gauge.

const GAUGE_TTL_MS = 60_000;
const FETCH_TIMEOUT_MS = 5_000;
// How many SOL events to try when the soonest has no usable ladder.
const EVENT_TRIES = 2;

export interface GaugeLadder {
  source: GaugeSource;
  closesAt: string;
  ticker: string;
  url: string;
  points: GaugePoint[];
}

export type Gauge =
  | { available: false }
  | ({
      available: true;
      // The live SOL price from Phoenix, in micro-USD, or null when it is not back in time.
      price: bigint | null;
      headline: string;
      // Every live ladder, the one above first. Each venue quotes its own strikes and close.
      ladders: GaugeLadder[];
    } & GaugeLadder);

let cached: { gauge: Gauge; at: number } | null = null;
let loading: Promise<Gauge> | null = null;

async function kalshiLadder(now: number): Promise<Ladder | null> {
  const events = await cachedKalshi("/events", { series_ticker: SOL_SERIES, status: "open", limit: "50" });
  for (const ticker of gaugeEventTickers(events, now).slice(0, EVENT_TRIES)) {
    try {
      const ladder = readLadder(await cachedKalshi("/markets", { event_ticker: ticker, limit: "1000" }), now);
      if (ladder) return ladder;
    } catch (error) {
      // One event failing to load should not hide the next one.
      console.warn(`Kalshi gauge: ${ticker} failed`, error);
    }
  }
  return null;
}

async function polymarketLadder(now: number): Promise<Ladder | null> {
  const params = new URLSearchParams(solLadderSlugs(now).map((slug) => ["slug", slug]));
  const response = await fetch(`${POLYMARKET_API}/events?${params}`, {
    headers: { accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Polymarket answered ${response.status}`);
  return readPolymarketSolLadder(await response.json(), now, GAUGE_LEAD_MS);
}

async function loadGauge(): Promise<Gauge> {
  const now = Date.now();
  const [kalshi, polymarket, price] = await Promise.all([
    kalshiLadder(now).catch((error) => {
      console.warn("Kalshi gauge failed", error);
      return null;
    }),
    polymarketLadder(now).catch((error) => {
      console.warn("Polymarket gauge failed", error);
      return null;
    }),
    currentPrice(),
  ]);
  const ladders: GaugeLadder[] = [];
  if (kalshi) ladders.push({ source: "Kalshi", ...kalshi });
  if (polymarket) ladders.push({ source: "Polymarket", ...polymarket });
  for (const ladder of ladders) {
    const headline = gaugeHeadline(ladder.points, price, closeDayText(ladder.closesAt, now));
    if (headline) return { available: true, price, headline, ...ladder, ladders };
  }
  return { available: false };
}

export async function solGauge(): Promise<Gauge> {
  if (cached && Date.now() - cached.at <= GAUGE_TTL_MS) return cached.gauge;
  // Requests that arrive while the venues are being asked share that one answer.
  if (!loading) {
    loading = loadGauge()
      .catch((error): Gauge => {
        console.warn("SOL gauge failed", error);
        return { available: false };
      })
      .then((gauge) => {
        cached = { gauge, at: Date.now() };
        return gauge;
      })
      .finally(() => {
        loading = null;
      });
  }
  return loading;
}
