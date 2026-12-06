import type { EventKind, MarketEvent } from "@/lib/events/calendar";
import { hourlyRateFromPercent, RATE_SCALE } from "./funding";
import { applyBpsCeil, BPS, LAMPORTS_PER_SOL } from "./units";

// What Event Shield would have done through past announcements: latch 30 minutes before, unlatch two
// hours after (the default), and compare the dollar value it kept with plain SOL over the same window.
// Money is integer micro-dollars and lamports throughout, like the rest of src/lib/latch.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// Keep in step with LOCK_LEAD_MS and the first UNLOCK_AFTER_HOURS in src/server/shield/shield-service.ts.
export const SHIELD_LEAD_MS = 30 * MINUTE;
export const SHIELD_HOLD_AFTER_MS = 2 * HOUR;
export const BACKTEST_LOOKBACK_MS = 90 * DAY;
export const CANDLE_MS = HOUR;

// The hourly earnings must cover at least this share of the window, or they are left out.
const MIN_EARNINGS_COVERAGE_BPS = 9_000n;

export interface ShieldWindow {
  lockAt: number;
  unlockAt: number;
}

export function backtestWindow(eventAt: number): ShieldWindow {
  return { lockAt: eventAt - SHIELD_LEAD_MS, unlockAt: eventAt + SHIELD_HOLD_AFTER_MS };
}

// Announcements whose whole shield window falls within the lookback and has already ended, oldest first.
export function backtestEvents(events: readonly MarketEvent[], now: number, lookbackMs = BACKTEST_LOOKBACK_MS): MarketEvent[] {
  return events
    .filter((event) => {
      const { lockAt, unlockAt } = backtestWindow(event.at);
      return lockAt >= now - lookbackMs && unlockAt <= now;
    })
    .sort((a, b) => a.at - b.at);
}

// The close of the last candle that finished at or before `atMs`. Points are [candle open time in ms,
// close in micro-dollars], oldest first, as toPricePoints returns them. The close must be at most two
// candles old, so one missing candle is tolerated and a longer gap drops the event rather than guessing.
export function priceAt(points: readonly (readonly [number, bigint])[], atMs: number, candleMs = CANDLE_MS): bigint | null {
  let found: readonly [number, bigint] | undefined;
  for (const point of points) {
    if (point[0] + candleMs > atMs) break;
    found = point;
  }
  if (!found || found[1] <= 0n) return null;
  return atMs - (found[0] + candleMs) <= 2 * candleMs ? found[1] : null;
}

export interface HourlyRatePoint {
  // Seconds since the epoch, at the end of the hour the rate applies to.
  timestamp: number;
  percentPerHour: number;
}

// Hourly earnings on `notionalMicroUsd` held from lockAt to unlockAt, prorated by how much of each
// rate's hour the window covers. Positive means a latch earned. Null when the rates cover too little
// of the window to say.
export function earningsInWindow(
  notionalMicroUsd: bigint,
  rates: readonly HourlyRatePoint[],
  { lockAt, unlockAt }: ShieldWindow,
): bigint | null {
  const heldMs = BigInt(unlockAt - lockAt);
  if (heldMs <= 0n) return 0n;
  let coveredMs = 0n;
  // Sum of rate x overlap in ms, at RATE_SCALE.
  let weighted = 0n;
  const seen = new Set<number>();
  for (const rate of rates) {
    if (!Number.isFinite(rate.timestamp) || !Number.isFinite(rate.percentPerHour)) continue;
    // Phoenix stamps hourly rates a second or so after the hour; snap to the hour so duplicates collapse.
    const end = Math.round((rate.timestamp * 1000) / HOUR) * HOUR;
    if (seen.has(end)) continue;
    const overlap = Math.min(end, unlockAt) - Math.max(end - HOUR, lockAt);
    if (overlap <= 0) continue;
    seen.add(end);
    coveredMs += BigInt(overlap);
    weighted += hourlyRateFromPercent(rate.percentPerHour) * BigInt(overlap);
  }
  if (coveredMs * BPS < heldMs * MIN_EARNINGS_COVERAGE_BPS) return null;
  // Truncates toward zero: earnings are never overstated, and costs within a micro-dollar.
  return (notionalMicroUsd * weighted) / (RATE_SCALE * BigInt(HOUR));
}

export interface BacktestRow {
  eventId: string;
  kind: EventKind;
  at: number;
  lockAt: number;
  unlockAt: number;
  lockPriceMicroUsd: bigint;
  unlockPriceMicroUsd: bigint;
  // SOL's change across the window, in basis points.
  changeBps: bigint;
  // The dollar value a latch held through the window.
  keptMicroUsd: bigint;
  // What the same SOL was worth when the window closed.
  plainMicroUsd: bigint;
  // kept minus plain: positive when the shield kept more than plain SOL.
  swingMicroUsd: bigint;
  // Latching and unlatching, together.
  feesMicroUsd: bigint;
  // Positive when the latch earned; null when the hourly rates for the window are missing.
  earningsMicroUsd: bigint | null;
}

export interface BacktestInput {
  lamports: bigint;
  // Taker plus builder fee, charged on the dollar value at latch and again at unlatch.
  feeBps: bigint;
  // Candle points as [open time in ms, close in micro-dollars], oldest first.
  points: readonly (readonly [number, bigint])[];
  // Hourly rates for each event id. A missing entry leaves that event's earnings out.
  rates: ReadonlyMap<string, readonly HourlyRatePoint[]>;
}

// One event, or null when the price history does not cover its window.
export function backtestEvent(event: MarketEvent, input: BacktestInput): BacktestRow | null {
  if (input.lamports <= 0n) throw new RangeError("amount must be positive");
  if (input.feeBps < 0n || input.feeBps >= BPS) throw new RangeError("fee must be between 0 and 10000 bps");
  const window = backtestWindow(event.at);
  const lockPriceMicroUsd = priceAt(input.points, window.lockAt);
  const unlockPriceMicroUsd = priceAt(input.points, window.unlockAt);
  if (lockPriceMicroUsd === null || unlockPriceMicroUsd === null) return null;

  const keptMicroUsd = (input.lamports * lockPriceMicroUsd) / LAMPORTS_PER_SOL;
  const plainMicroUsd = (input.lamports * unlockPriceMicroUsd) / LAMPORTS_PER_SOL;
  const rates = input.rates.get(event.id);
  return {
    eventId: event.id,
    kind: event.kind,
    at: event.at,
    ...window,
    lockPriceMicroUsd,
    unlockPriceMicroUsd,
    changeBps: ((unlockPriceMicroUsd - lockPriceMicroUsd) * BPS) / lockPriceMicroUsd,
    keptMicroUsd,
    plainMicroUsd,
    swingMicroUsd: keptMicroUsd - plainMicroUsd,
    feesMicroUsd: applyBpsCeil(keptMicroUsd, input.feeBps) + applyBpsCeil(plainMicroUsd, input.feeBps),
    earningsMicroUsd: rates ? earningsInWindow(keptMicroUsd, rates, window) : null,
  };
}

export interface BacktestTotals {
  events: number;
  // Every swing the shield sat out, ignoring direction.
  swingsAvoidedMicroUsd: bigint;
  // Swings added up with their sign: positive when the shield kept more than plain SOL overall.
  netMicroUsd: bigint;
  feesMicroUsd: bigint;
  // Over the events whose hourly rates are known.
  earningsMicroUsd: bigint;
  // Fees less earnings.
  costMicroUsd: bigint;
  // How many events are missing their hourly earnings.
  earningsMissing: number;
}

export interface Backtest {
  rows: BacktestRow[];
  totals: BacktestTotals;
}

export function totalsOf(rows: readonly BacktestRow[]): BacktestTotals {
  let swingsAvoidedMicroUsd = 0n;
  let netMicroUsd = 0n;
  let feesMicroUsd = 0n;
  let earningsMicroUsd = 0n;
  let earningsMissing = 0;
  for (const row of rows) {
    swingsAvoidedMicroUsd += row.swingMicroUsd < 0n ? -row.swingMicroUsd : row.swingMicroUsd;
    netMicroUsd += row.swingMicroUsd;
    feesMicroUsd += row.feesMicroUsd;
    if (row.earningsMicroUsd === null) earningsMissing += 1;
    else earningsMicroUsd += row.earningsMicroUsd;
  }
  return {
    events: rows.length,
    swingsAvoidedMicroUsd,
    netMicroUsd,
    feesMicroUsd,
    earningsMicroUsd,
    costMicroUsd: feesMicroUsd - earningsMicroUsd,
    earningsMissing,
  };
}

// Every past event in the lookback that the history covers, oldest first, with totals.
export function runBacktest(events: readonly MarketEvent[], now: number, input: BacktestInput): Backtest {
  const rows = backtestEvents(events, now).flatMap((event) => backtestEvent(event, input) ?? []);
  return { rows, totals: totalsOf(rows) };
}
