import { closeDayText, gaugeEventTickers, gaugeHeadline, readLadder, type GaugePoint } from "@/lib/events/gauge";
import { SOL_SERIES } from "@/lib/events/kalshi";
import { cachedKalshi, currentPrice } from "./odds-service";

// The SOL Fear Gauge, read from Kalshi's public market data with no key. Like the odds, it is only
// information: every failure becomes { available: false } and the page hides the gauge.

const GAUGE_TTL_MS = 60_000;
// How many SOL events to try when the soonest has no usable ladder.
const EVENT_TRIES = 2;

export type Gauge =
  | { available: false }
  | {
      available: true;
      // The live SOL price from Phoenix, in micro-USD, or null when it is not back in time.
      price: bigint | null;
      closesAt: string;
      ticker: string;
      url: string;
      points: GaugePoint[];
      headline: string;
    };

let cached: { gauge: Gauge; at: number } | null = null;
let loading: Promise<Gauge> | null = null;

async function loadGauge(): Promise<Gauge> {
  const now = Date.now();
  const [events, price] = await Promise.all([
    cachedKalshi("/events", { series_ticker: SOL_SERIES, status: "open", limit: "50" }),
    currentPrice(),
  ]);
  for (const ticker of gaugeEventTickers(events, now).slice(0, EVENT_TRIES)) {
    let ladder;
    try {
      ladder = readLadder(await cachedKalshi("/markets", { event_ticker: ticker, limit: "1000" }), now);
    } catch (error) {
      // One event failing to load should not hide the next one.
      console.warn(`Kalshi gauge: ${ticker} failed`, error);
      continue;
    }
    if (!ladder) continue;
    const headline = gaugeHeadline(ladder.points, price, closeDayText(ladder.closesAt, now));
    if (!headline) continue;
    return { available: true, price, closesAt: ladder.closesAt, ticker: ladder.ticker, url: ladder.url, points: ladder.points, headline };
  }
  return { available: false };
}

export async function solGauge(): Promise<Gauge> {
  if (cached && Date.now() - cached.at <= GAUGE_TTL_MS) return cached.gauge;
  // Requests that arrive while Kalshi is being asked share that one answer.
  if (!loading) {
    loading = loadGauge()
      .catch((error): Gauge => {
        console.warn("Kalshi gauge failed", error);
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
