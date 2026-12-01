// Pure readers for Kalshi's public market data (trade-api v2). Every input is untrusted JSON, so
// each reader checks shapes and returns null rather than throwing on anything unexpected.
// Prices are dollars per $1 contract, read as basis points of a dollar (0.4100 is 4100).

export const KALSHI_API = "https://api.elections.kalshi.com/trade-api/v2";
export const SOL_SERIES = "KXSOLD";

// Only quotes this tight are read as a price. A wider spread says too little about the odds.
const MAX_SPREAD_BPS = 1500;
// The soonest SOL event is skipped when it closes this soon: its odds have mostly settled.
export const MIN_SOL_LEAD_MS = 30 * 60_000;

export interface SolOdds {
  // The price SOL must be at or above for "yes", in micro-USD.
  strikeMicroUsd: bigint;
  // Chance of "yes" in whole percent, from the middle of the yes bid and ask.
  probabilityPercent: number;
  // When the market closes, ISO 8601.
  closesAt: string;
  ticker: string;
  source: "Kalshi";
  url: string;
}

export interface EventOdds {
  // The likeliest outcome, in plain words that complete "a 92% chance on ...".
  outcome: string;
  probabilityPercent: number;
  ticker: string;
  source: "Kalshi";
  url: string;
}

interface Quote {
  bidBps: number;
  askBps: number;
  midBps: number;
}

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function list(json: unknown, key: string): Raw[] {
  if (!isRecord(json) || !Array.isArray(json[key])) return [];
  return (json[key] as unknown[]).filter(isRecord);
}

// "0.4100" as 4100. Null for anything that is not a price between $0 and $1.
export function dollarsToBps(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d+(\.\d{1,6})?$/.test(value)) return null;
  const bps = Math.round(Number(value) * 10_000);
  return bps >= 0 && bps <= 10_000 ? bps : null;
}

// A two-sided yes quote, or null when the book is empty, crossed or too wide to mean much.
export function quoteOf(market: Raw): Quote | null {
  const bidBps = dollarsToBps(market.yes_bid_dollars);
  const askBps = dollarsToBps(market.yes_ask_dollars);
  if (bidBps === null || askBps === null) return null;
  if (bidBps <= 0 || askBps >= 10_000 || askBps < bidBps || askBps - bidBps > MAX_SPREAD_BPS) return null;
  return { bidBps, askBps, midBps: (bidBps + askBps) / 2 };
}

// Whole percent, kept between 1 and 99: an open market is never a certainty either way.
function percent(midBps: number): number {
  return Math.min(99, Math.max(1, Math.round(midBps / 100)));
}

function isOpen(market: Raw): boolean {
  return market.status === undefined || market.status === "active" || market.status === "open";
}

export function seriesUrl(series: string): string {
  return `https://kalshi.com/markets/${series.toLowerCase()}`;
}

// The page for the event a market belongs to, so the link shows the market being quoted. Falls back
// to the series page, which shows its soonest event.
export function marketUrl(market: Raw, series: string): string {
  const event = market.event_ticker;
  if (typeof event !== "string" || !/^[A-Z0-9]+-[A-Z0-9-]+$/.test(event) || !event.startsWith(`${series}-`)) return seriesUrl(series);
  return `${seriesUrl(series)}/${event.toLowerCase()}`;
}

// Open SOL events to try, soonest first, skipping any that close within MIN_SOL_LEAD_MS.
export function solEventTickers(eventsJson: unknown, now: number): string[] {
  return list(eventsJson, "events")
    .map((event) => ({ ticker: event.event_ticker, at: typeof event.strike_date === "string" ? Date.parse(event.strike_date) : NaN }))
    .filter((e): e is { ticker: string; at: number } => typeof e.ticker === "string" && Number.isFinite(e.at) && e.at - now >= MIN_SOL_LEAD_MS)
    .sort((a, b) => a.at - b.at)
    .map((e) => e.ticker);
}

// The "SOL at or above $X" market of one event whose strike is nearest the current price. Without a
// price, the market nearest even odds stands in, which is the strike traders think SOL is near.
export function pickSolMarket(marketsJson: unknown, priceMicroUsd: bigint | null, now: number): SolOdds | null {
  let best: { odds: SolOdds; distance: number } | null = null;
  for (const market of list(marketsJson, "markets")) {
    if (!isOpen(market) || market.strike_type !== "greater") continue;
    const strike = market.floor_strike;
    const closesAt = market.close_time;
    const ticker = market.ticker;
    if (typeof strike !== "number" || !Number.isFinite(strike) || strike <= 0) continue;
    if (typeof closesAt !== "string" || !(Date.parse(closesAt) > now) || typeof ticker !== "string") continue;
    const quote = quoteOf(market);
    if (!quote) continue;
    // Kalshi writes "$73 or above" as a floor of 72.9999. Rounded to the cent it reads as $73.
    const strikeMicroUsd = BigInt(Math.round(strike * 100)) * 10_000n;
    const distance =
      priceMicroUsd && priceMicroUsd > 0n
        ? Number(strikeMicroUsd > priceMicroUsd ? strikeMicroUsd - priceMicroUsd : priceMicroUsd - strikeMicroUsd)
        : Math.abs(quote.midBps - 5_000);
    if (best && distance >= best.distance) continue;
    best = {
      distance,
      odds: {
        strikeMicroUsd,
        probabilityPercent: percent(quote.midBps),
        closesAt,
        ticker,
        source: "Kalshi",
        url: marketUrl(market, SOL_SERIES),
      },
    };
  }
  return best?.odds ?? null;
}

// Fed decision outcomes by the suffix of their Kalshi ticker, as words for "a 92% chance on ...".
const FED_OUTCOMES: Record<string, string> = {
  H0: "rates staying the same",
  H25: "a 0.25 point rate rise",
  H26: "a rate rise of more than 0.25 points",
  C25: "a 0.25 point rate cut",
  C26: "a rate cut of more than 0.25 points",
};

// The likeliest outcome of one KXFEDDECISION event, shown only when traders favour it. A near-certain
// outcome can lose its quote (nobody sells yes at $1), and the best of the rest would then headline
// an unlikely outcome.
export function readFedDecision(marketsJson: unknown, now: number): EventOdds | null {
  let best: { odds: EventOdds; midBps: number } | null = null;
  for (const market of list(marketsJson, "markets")) {
    const ticker = market.ticker;
    if (!isOpen(market) || typeof ticker !== "string") continue;
    if (typeof market.close_time === "string" && !(Date.parse(market.close_time) > now)) continue;
    const outcome = FED_OUTCOMES[ticker.slice(ticker.lastIndexOf("-") + 1)];
    const quote = quoteOf(market);
    if (!outcome || !quote || (best && quote.midBps <= best.midBps)) continue;
    best = {
      midBps: quote.midBps,
      odds: { outcome, probabilityPercent: percent(quote.midBps), ticker, source: "Kalshi", url: marketUrl(market, "KXFEDDECISION") },
    };
  }
  return best && best.midBps >= 5_000 ? best.odds : null;
}

export interface EventResult {
  // What happened, as a short plain sentence.
  text: string;
  source: "Kalshi";
  url: string;
}

const FED_RESULTS: Record<string, string> = {
  H0: "The Fed held rates steady",
  H25: "The Fed raised rates by 0.25 points",
  H26: "The Fed raised rates by more than 0.25 points",
  C25: "The Fed cut rates by 0.25 points",
  C26: "The Fed cut rates by more than 0.25 points",
};

function settled(market: Raw): "yes" | "no" | null {
  return market.result === "yes" || market.result === "no" ? market.result : null;
}

// What the Fed decided, from the one KXFEDDECISION market that settled yes.
export function readFedResult(marketsJson: unknown): EventResult | null {
  const winners = list(marketsJson, "markets").filter((market) => settled(market) === "yes" && typeof market.ticker === "string");
  if (winners.length !== 1) return null;
  const ticker = winners[0].ticker as string;
  const text = FED_RESULTS[ticker.slice(ticker.lastIndexOf("-") + 1)];
  return text ? { text, source: "Kalshi", url: marketUrl(winners[0], "KXFEDDECISION") } : null;
}

// The monthly CPI figure, from where the settled "above X%" markets switch from yes to no. Kalshi's
// strikes step by 0.1 and CPI is reported to one decimal, so neighbouring yes and no strikes pin it.
export function readCpiResult(marketsJson: unknown, month: string): EventResult | null {
  let highestYes: number | null = null;
  let lowestNo: number | null = null;
  let sample: Raw | null = null;
  for (const market of list(marketsJson, "markets")) {
    const result = settled(market);
    const strike = market.floor_strike;
    if (!result || market.strike_type !== "greater" || typeof strike !== "number" || !Number.isFinite(strike)) continue;
    sample ??= market;
    if (result === "yes" && (highestYes === null || strike > highestYes)) highestYes = strike;
    if (result === "no" && (lowestNo === null || strike < lowestNo)) lowestNo = strike;
  }
  if (!sample || (highestYes !== null && lowestNo !== null && highestYes >= lowestNo)) return null;
  let text: string;
  if (highestYes !== null && lowestNo !== null && Math.round((lowestNo - highestYes) * 10) === 1) {
    text = `${month} inflation came in at ${formatChange(lowestNo)}`;
  } else if (highestYes !== null && lowestNo !== null) {
    text = `${month} inflation came in above ${formatChange(highestYes)}, at most ${formatChange(lowestNo)}`;
  } else if (highestYes !== null) {
    text = `${month} inflation came in above ${formatChange(highestYes)}`;
  } else {
    text = `${month} inflation came in at ${formatChange(lowestNo!)} or less`;
  }
  return { text, source: "Kalshi", url: marketUrl(sample, "KXCPI") };
}

function formatChange(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded < 0 ? "-" : ""}${Math.abs(rounded).toFixed(1)}%`;
}

// From one KXCPI event, the "monthly CPI above X%" market nearest even odds: the one that says most
// about where traders expect the number to land.
export function readCpi(marketsJson: unknown, month: string, now: number): EventOdds | null {
  let best: { odds: EventOdds; distance: number } | null = null;
  for (const market of list(marketsJson, "markets")) {
    const ticker = market.ticker;
    const strike = market.floor_strike;
    if (!isOpen(market) || market.strike_type !== "greater" || typeof ticker !== "string") continue;
    if (typeof strike !== "number" || !Number.isFinite(strike)) continue;
    if (typeof market.close_time === "string" && !(Date.parse(market.close_time) > now)) continue;
    const quote = quoteOf(market);
    if (!quote) continue;
    const distance = Math.abs(quote.midBps - 5_000);
    if (best && distance >= best.distance) continue;
    best = {
      distance,
      odds: {
        outcome: `monthly inflation for ${month} coming in above ${formatChange(strike)}`,
        probabilityPercent: percent(quote.midBps),
        ticker,
        source: "Kalshi",
        url: marketUrl(market, "KXCPI"),
      },
    };
  }
  return best?.odds ?? null;
}
