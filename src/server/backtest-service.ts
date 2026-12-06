import { EVENTS } from "@/lib/events/calendar";
import {
  CANDLE_MS,
  SHIELD_HOLD_AFTER_MS,
  SHIELD_LEAD_MS,
  backtestEvents,
  backtestWindow,
  runBacktest,
  type HourlyRatePoint,
} from "@/lib/latch/backtest";
import { toPricePoints } from "@/lib/latch/history";
import { SOL_SYMBOL } from "@/lib/phoenix/client";
import { UserError } from "./http";
import { marketSummary, phoenixContext } from "./latch-service";

// The Event Shield backtest reads Phoenix's hourly SOL candles for the last 90 days (they reach that
// far at 1 hour, so no 4 hour rounding), the hourly rates around each past announcement, and today's
// fee. The inputs are cached; each amount is a cheap pure calculation over them.

const DATA_TTL_MS = 10 * 60_000;
// 90 days of hourly candles, plus a margin for the one still open.
const CANDLE_LIMIT = 2_200;
const HOUR = 3_600_000;
export const DEFAULT_BACKTEST_LAMPORTS = 1_000_000_000n;
const MAX_BACKTEST_LAMPORTS = 100_000n * 1_000_000_000n;

interface BacktestData {
  now: number;
  points: [number, bigint][];
  rates: Map<string, HourlyRatePoint[]>;
  feeBps: bigint;
}

let cached: { data: BacktestData; at: number } | null = null;
let loading: Promise<BacktestData> | null = null;

function toRates(raw: readonly unknown[]): HourlyRatePoint[] {
  return raw
    .map((point) => {
      const p = point as { timestamp: number | string; fundingRatePercentage?: string; fundingRatePercent?: number | string };
      return { timestamp: Number(p.timestamp), percentPerHour: Number(p.fundingRatePercentage ?? p.fundingRatePercent) };
    })
    .filter((r) => Number.isFinite(r.timestamp) && Number.isFinite(r.percentPerHour));
}

async function loadData(): Promise<BacktestData> {
  const now = Date.now();
  const { ctx } = phoenixContext();
  const events = backtestEvents(EVENTS, now);
  const [candles, market, ...eventRates] = await Promise.all([
    ctx.phoenix.api.candles().getCandles(SOL_SYMBOL, { timeframe: "1h", limit: CANDLE_LIMIT }),
    marketSummary(),
    // Phoenix serves at most a week of rates per call, so each window is asked for on its own. A
    // failure only leaves that event's earnings out.
    ...events.map(async (event) => {
      const { lockAt, unlockAt } = backtestWindow(event.at);
      try {
        const history = await ctx.phoenix.api
          .funding()
          .getFundingRateHistory(SOL_SYMBOL, { startTime: lockAt - HOUR, endTime: unlockAt + HOUR, limit: 12 });
        return [event.id, toRates(history.rates)] as const;
      } catch (error) {
        console.error("backtest rates failed", event.id, error);
        return null;
      }
    }),
  ]);
  return {
    now,
    points: toPricePoints(candles),
    rates: new Map(eventRates.filter((entry) => entry !== null)),
    feeBps: market.takerFeeBps + market.builderFeeBps,
  };
}

async function data(): Promise<BacktestData> {
  if (cached && Date.now() - cached.at <= DATA_TTL_MS) return cached.data;
  // Requests that arrive while Phoenix is being asked share that one answer.
  loading ??= loadData()
    .then((loaded) => {
      cached = { data: loaded, at: Date.now() };
      return loaded;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

export function parseBacktestLamports(value: string | null): bigint {
  if (value === null) return DEFAULT_BACKTEST_LAMPORTS;
  if (!/^[1-9]\d{0,18}$/.test(value)) throw new UserError("amount must be a positive whole number of lamports", 400);
  const lamports = BigInt(value);
  if (lamports > MAX_BACKTEST_LAMPORTS) throw new UserError("amount must be at most 100,000 SOL", 400);
  return lamports;
}

export async function shieldBacktest(lamports: bigint) {
  const { now, points, rates, feeBps } = await data();
  const { rows, totals } = runBacktest(EVENTS, now, { lamports, feeBps, points, rates });
  return {
    lamports,
    asOf: now,
    feeBps,
    candleMinutes: CANDLE_MS / 60_000,
    leadMinutes: SHIELD_LEAD_MS / 60_000,
    holdAfterMinutes: SHIELD_HOLD_AFTER_MS / 60_000,
    rows,
    totals,
  };
}
