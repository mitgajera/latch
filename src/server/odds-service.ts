import { inflationMonth, upcomingEvents, type MarketEvent } from "@/lib/events/calendar";
import {
  SOL_SERIES,
  pickSolMarket,
  readCpi,
  readFedDecision,
  solEventTickers,
  type EventOdds,
  type SolOdds,
} from "@/lib/events/kalshi";
import { kalshi } from "./kalshi-client";
import { marketSummary } from "./latch-service";

// Odds are information, read from Kalshi's public market data with no key. Any failure only hides
// the odds, so every fetch here is bounded and every error becomes a missing answer.

const ODDS_TTL_MS = 60_000;
const FETCH_TIMEOUT_MS = 4_000;
// How many SOL events to try when the soonest has no usable quote.
const SOL_EVENT_TRIES = 2;

export type Odds =
  | { available: false }
  | { available: true; sol: SolOdds | null; events: ({ eventId: string } & EventOdds)[] };

let cached: { odds: Odds; at: number } | null = null;
let loading: Promise<Odds> | null = null;

// The live SOL price from Phoenix, or null if it is not back in time. The odds then fall back to
// the market nearest even odds.
async function currentPrice(): Promise<bigint | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), FETCH_TIMEOUT_MS);
  });
  try {
    const price = await Promise.race([marketSummary().then((m) => m.markPriceMicroUsd), late]);
    return price && price > 0n ? price : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function solOdds(now: number): Promise<SolOdds | null> {
  const [events, price] = await Promise.all([
    kalshi("/events", { series_ticker: SOL_SERIES, status: "open", limit: "50" }),
    currentPrice(),
  ]);
  return solOddsNear(events, price, now);
}

// Kalshi's soonest daily SOL market with the strike closest to `levelMicroUsd`, for the Odds Shield.
export async function solOddsAt(levelMicroUsd: bigint, now = Date.now()): Promise<SolOdds | null> {
  const events = await kalshi("/events", { series_ticker: SOL_SERIES, status: "open", limit: "50" });
  return solOddsNear(events, levelMicroUsd, now);
}

async function solOddsNear(events: unknown, price: bigint | null, now: number): Promise<SolOdds | null> {
  let failure: unknown = null;
  for (const ticker of solEventTickers(events, now).slice(0, SOL_EVENT_TRIES)) {
    try {
      const odds = pickSolMarket(await kalshi("/markets", { event_ticker: ticker, limit: "1000" }), price, now);
      if (odds) return odds;
    } catch (error) {
      // One event failing to load should not hide the next one.
      failure = error;
    }
  }
  if (failure) throw failure;
  return null;
}

async function eventOdds(event: MarketEvent, now: number): Promise<({ eventId: string } & EventOdds) | null> {
  const markets = await kalshi("/markets", { event_ticker: event.kalshiEvent, status: "open", limit: "100" });
  const month = inflationMonth(event);
  const odds = event.kind === "rates" ? readFedDecision(markets, now) : month ? readCpi(markets, month, now) : null;
  return odds ? { eventId: event.id, ...odds } : null;
}

async function loadOdds(): Promise<Odds> {
  const now = Date.now();
  const [sol, ...events] = await Promise.allSettled([
    solOdds(now),
    ...upcomingEvents(now).map((event) => eventOdds(event, now)),
  ]);
  const solAnswer = sol.status === "fulfilled" ? sol.value : null;
  const eventAnswers = events.flatMap((result) => (result.status === "fulfilled" && result.value ? [result.value] : []));
  const failures = [sol, ...events].filter((result) => result.status === "rejected");
  if (failures.length) console.warn(`Kalshi odds: ${failures.length} request(s) failed`, (failures[0] as PromiseRejectedResult).reason);
  if (!solAnswer && eventAnswers.length === 0) return { available: false };
  return { available: true, sol: solAnswer, events: eventAnswers };
}

export async function marketOdds(): Promise<Odds> {
  if (cached && Date.now() - cached.at <= ODDS_TTL_MS) return cached.odds;
  // Requests that arrive while Kalshi is being asked share that one answer.
  if (!loading) {
    loading = loadOdds()
      .catch((): Odds => ({ available: false }))
      .then((odds) => {
        cached = { odds, at: Date.now() };
        return odds;
      })
      .finally(() => {
        loading = null;
      });
  }
  return loading;
}
