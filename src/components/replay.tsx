"use client";

import { useEffect, useState } from "react";
import { Figure, usdFormat } from "./figure";
import { FlatlineChart } from "./flatline-chart";
import { SlidingPill, useSlidingPill } from "./kit";
import { ChartState } from "./state-panel";
import { api, type HistoryRange } from "@/lib/client/api";
import { solToLamports, usd } from "@/lib/client/format";
import { useWide } from "@/lib/client/use-wide";
import { localDay, localDayStart, pointIndexAt, replayLatch } from "@/lib/latch/replay";

type Choice = HistoryRange | "date";
type Point = [number, bigint];

const CHOICES: { id: Choice; label: string }[] = [
  { id: "7d", label: "1 week" },
  { id: "30d", label: "1 month" },
  { id: "90d", label: "3 months" },
  { id: "date", label: "Pick a date" },
];

const DEFAULT_PICK_DAYS = 14;
const DAY_MS = 86_400_000;
const HISTORY_REFRESH_MS = 60_000;
const CHART_HEIGHT = "h-[260px] lg:h-[352px]";

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const dayYearFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

// "Oct 21", with the year added when it is not the year of the latest price.
function formatDay(ms: number, latestMs: number): string {
  return new Date(ms).getFullYear() === new Date(latestMs).getFullYear() ? dayFormat.format(ms) : dayYearFormat.format(ms);
}

function axis(value: number): string {
  return `$${Math.round(value).toLocaleString("en-US")}`;
}

// FlatlineChart pads the value range by 18% each side and draws within about 80% of its height,
// and a label pill is about 12% of the chart tall. Closer than that, the two pills would overlap.
function labelsWouldOverlap(market: number[], held: number): boolean {
  const values = market.concat(held);
  const hi = Math.max(...values);
  const span = Math.max(hi - Math.min(...values), hi * 0.04) * 1.36;
  const gap = span > 0 ? (Math.abs(held - market[market.length - 1]) / span) * 0.8 : 0;
  return gap < 0.14;
}

// A price change in words, to one decimal place. Under 0.1% either way reads as flat.
function movement(bps: bigint): string {
  const abs = bps < 0n ? -bps : bps;
  if (abs < 10n) return "about flat";
  return `${bps < 0n ? "down" : "up"} ${abs / 100n}.${(abs % 100n) / 10n}%`;
}

function usePriceHistory(range: HistoryRange) {
  const [loaded, setLoaded] = useState<Partial<Record<HistoryRange, Point[] | "error">>>({});
  const [attempt, setAttempt] = useState(0);
  // The last range with prices. While a new range loads, its prices stay on the chart, so the line
  // can morph into the new range instead of blinking through a loading block.
  const [lastRange, setLastRange] = useState(range);
  if (lastRange !== range && Array.isArray(loaded[range])) setLastRange(range);
  const own = loaded[range];
  const fallback = loaded[lastRange];
  const entry = own === undefined && Array.isArray(fallback) ? fallback : own;
  // Answers are kept per range, so one that lands after the user moved on is still worth keeping.
  // A failed refresh keeps the prices already shown.
  useEffect(() => {
    const load = () =>
      api
        .history(range)
        .then((h) => setLoaded((prev) => ({ ...prev, [range]: h.points.map(([t, p]): Point => [t, BigInt(p)]) })))
        .catch(() => setLoaded((prev) => (Array.isArray(prev[range]) ? prev : { ...prev, [range]: "error" })));
    load();
    const timer = setInterval(load, HISTORY_REFRESH_MS);
    return () => clearInterval(timer);
  }, [range, attempt]);
  const retry = () => setAttempt((n) => n + 1);
  return { points: entry === "error" ? null : (entry ?? null), failed: entry === "error", pending: own === undefined, retry };
}

const microUsd = usdFormat();
const wholeUsd = usdFormat({ cents: false });

export function Replay() {
  const wide = useWide();
  const [choice, setChoice] = useState<Choice>("30d");
  const choiceGroup = useSlidingPill<HTMLDivElement>(choice);
  // null until the user edits the date, so a cleared field stays cleared.
  const [day, setDay] = useState<string | null>(null);
  const [amount, setAmount] = useState("10");
  const range: HistoryRange = choice === "date" ? "90d" : choice;
  const { points, failed, pending, retry } = usePriceHistory(range);

  const lamports = solToLamports(amount);
  const latestMs = points?.length ? points[points.length - 1][0] : 0;
  const firstDay = points?.length ? localDay(points[0][0]) : undefined;
  // The latest day to pick is yesterday, so the chart always has some time after the latch.
  const lastDay = points?.length ? localDay(points[points.length - 1][0] - DAY_MS) : undefined;
  // Until the user picks a day, start two weeks before the latest price.
  const pickedDay = day ?? (points?.length ? localDay(points[points.length - 1][0] - DEFAULT_PICK_DAYS * DAY_MS) : "");
  const dayStart = localDayStart(pickedDay);
  const firstStart = firstDay ? localDayStart(firstDay) : null;
  const lastStart = lastDay ? localDayStart(lastDay) : null;
  const dayInRange = dayStart !== null && firstStart !== null && lastStart !== null && dayStart >= firstStart && dayStart <= lastStart;
  // While a new range loads, the points on screen belong to the previous range, so a day outside
  // them is not the user's mistake yet: it is judged once the right prices arrive.
  const dayProblem =
    choice === "date" && points?.length && !dayInRange && !pending
      ? `Pick a day between ${formatDay(points[0][0], latestMs)} and ${formatDay(lastStart ?? latestMs - DAY_MS, latestMs)}.`
      : null;
  // A picked day outside the prices on screen has no result yet: better blank than another day's.
  const latchAt =
    points?.length && !dayProblem && !(choice === "date" && !dayInRange)
      ? choice === "date" && dayStart !== null
        ? pointIndexAt(points, dayStart)
        : 0
      : -1;

  // When picking a date, show some of the days before it so the latch point has context.
  const start = choice === "date" && latchAt > 0 ? Math.max(0, latchAt - Math.max(6, Math.round((points!.length - latchAt) / 3))) : 0;
  const shown = points && latchAt >= 0 ? points.slice(start) : [];
  const then = points && latchAt >= 0 ? points[latchAt] : null;
  const now = points?.length ? points[points.length - 1] : null;
  const result = then && now && lamports && lamports > 0n ? replayLatch(lamports, then[1], now[1]) : null;
  const solAmount = lamports ? Number(lamports) / 1e9 : 0;
  const market = shown.map(([, p]) => (Number(p) / 1e6) * solAmount);
  const heldValue = result ? Number(result.latchedMicroUsd) / 1e6 : 0;
  const thenLabel = then ? formatDay(then[0], latestMs) : "";
  const hint = result
    ? null
    : (dayProblem ??
      (lamports === null ? "Enter an amount of SOL, like 10 or 2.5." : lamports === 0n ? "Enter an amount above zero." : null));

  return (
    <section aria-labelledby="replay-title" className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_500px] lg:gap-x-14 lg:gap-y-6">
      <div className="lg:col-start-1 lg:row-start-1">
        <h2 id="replay-title" className="font-display text-[32px] leading-none font-medium tracking-[-0.035em] lg:text-[44px]">
          If you had latched
        </h2>
        <p className="mt-3 max-w-[520px] text-base leading-relaxed text-muted">
          Pick a moment and an amount. See what latching then would have kept, using real SOL prices from Phoenix.
        </p>
      </div>

      <div className="lift rounded-[20px] bg-paper p-[18px] shadow-panel md:p-[22px] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
        <div ref={choiceGroup} role="group" aria-label="When to latch" className="relative isolate grid grid-cols-2 gap-1 rounded-[14px] bg-card p-1 sm:grid-cols-4">
          <SlidingPill className="rounded-[10px] bg-paper shadow-segment" />
          {CHOICES.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={choice === id}
              onClick={() => setChoice(id)}
              className={`h-[36px] rounded-[10px] text-[13px] font-medium whitespace-nowrap transition-[color,transform] duration-200 ease-out active:scale-[.97] motion-reduce:transition-none ${
                choice === id ? "text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {choice === "date" && (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-[14px] bg-card px-4 py-2.5 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-forest">
            <label htmlFor="replay-day" className="text-[13px] text-muted">
              Latch on
            </label>
            <input
              id="replay-day"
              type="date"
              value={pickedDay}
              min={firstDay}
              max={lastDay}
              onChange={(event) => setDay(event.target.value)}
              className="tabular bg-transparent text-right text-base font-medium outline-none"
            />
          </div>
        )}

        <div className="mt-3 flex items-baseline justify-between gap-3 rounded-[14px] bg-card px-4 py-3 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-forest">
          <label htmlFor="replay-amount" className="text-[13px] text-muted">
            Amount
          </label>
          <span className="flex min-w-0 items-baseline gap-1.5">
            <input
              id="replay-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value.replace(",", "."))}
              style={{ width: `${Math.min(Math.max(amount.length, 1), 9) + 0.4}ch` }}
              className="tabular min-w-0 bg-transparent text-right font-display text-[28px] font-medium tracking-[-0.03em] outline-none"
              aria-invalid={lamports === null || lamports === 0n}
              aria-describedby={hint && !dayProblem ? "replay-hint" : undefined}
            />
            <span className="text-base text-muted">SOL</span>
          </span>
        </div>

        <div
          aria-busy={pending || undefined}
          className={`transition-opacity duration-200 motion-reduce:transition-none ${pending ? "opacity-60" : ""}`}
        >
          {result && then && now ? (
            <>
              <dl className="tabular mt-4 text-sm">
                <div className="flex justify-between gap-4 py-[11px] text-muted">
                  <dt>Latched on {thenLabel}</dt>
                  <dd className="font-medium text-forest">
                    <Figure value={Number(result.latchedMicroUsd)} format={microUsd} />
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-t border-line py-[11px] text-muted">
                  <dt>Not latched, today</dt>
                  <dd className="font-medium text-ink">
                    <Figure value={Number(result.notLatchedMicroUsd)} format={microUsd} />
                  </dd>
                </div>
              </dl>
              <div
                className={`mt-2 rounded-[18px] px-[18px] pt-4 pb-3.5 ${
                  result.outcome === "latch" ? "bg-forest text-paper" : result.outcome === "hold" ? "bg-amber text-amber-ink" : "bg-card text-ink"
                }`}
                aria-live="polite"
                aria-atomic="true"
              >
                {result.outcome === "latch" ? (
                  <>
                    <div className="text-[13px] text-forest-soft">You would have kept</div>
                    <div className="tabular font-display text-[36px] leading-tight font-medium tracking-[-0.04em]">
                      <Figure value={Number(result.differenceMicroUsd)} format={microUsd} animate="roll" /> more
                    </div>
                  </>
                ) : result.outcome === "hold" ? (
                  <>
                    <div className="text-[13px]">Not latching would have been</div>
                    <div className="tabular font-display text-[36px] leading-tight font-medium tracking-[-0.04em]">
                      <Figure value={Number(-result.differenceMicroUsd)} format={microUsd} animate="roll" /> better
                    </div>
                    <p className="mt-1 text-[13px] leading-snug">SOL went up, and a latch gives up gains to keep the dollar value steady.</p>
                  </>
                ) : (
                  <div className="font-display text-[28px] leading-tight font-medium tracking-[-0.03em]">About the same either way</div>
                )}
              </div>
              <p className="tabular mt-3 text-xs leading-relaxed text-muted">
                SOL was {usd(then[1])} on {thenLabel} and is {usd(now[1])} now ({movement(result.changeBps)}). Before fees and earnings.
              </p>
            </>
          ) : hint ? (
            <p id="replay-hint" role="status" className={`mt-4 text-sm ${dayProblem ? "text-amber-ink" : "text-muted"}`}>
              {hint}
            </p>
          ) : null}
        </div>
      </div>

      <div className="lg:col-start-1 lg:row-start-2">
        {failed ? (
          <ChartState kind="error" action={{ label: "Try again", onClick: retry }} className={CHART_HEIGHT}>
            Phoenix did not send SOL prices just now.
          </ChartState>
        ) : shown.length > 1 && then && now && result ? (
          <div
            aria-busy={pending}
            className={`h-[260px] overflow-hidden rounded-[24px] bg-paper shadow-card transition-opacity duration-200 motion-reduce:transition-none lg:h-[352px] ${pending ? "opacity-60" : ""}`}
          >
            <FlatlineChart
              market={market}
              heldValue={heldValue}
              latchIndex={latchAt - start}
              heldLabel={`Latched ${usd(result.latchedMicroUsd, { cents: false })}`}
              marketLabel={
                labelsWouldOverlap(market, heldValue) ? undefined : `Not latched ${usd(result.notLatchedMicroUsd, { cents: false })}`
              }
              heldPill={
                <>
                  Latched <Figure value={Number(result.latchedMicroUsd)} format={wholeUsd} animate="roll" />
                </>
              }
              marketPill={
                <>
                  Not latched <Figure value={Number(result.notLatchedMicroUsd)} format={wholeUsd} animate="roll" />
                </>
              }
              latchCaption={`Latch ${thenLabel}`}
              height={wide ? 352 : 260}
              formatAxis={axis}
            />
          </div>
        ) : pending ? (
          <ChartState kind="loading" className={CHART_HEIGHT}>
            Loading SOL prices
          </ChartState>
        ) : points && (dayProblem || shown.length > 1) ? (
          <ChartState kind="empty" className={CHART_HEIGHT}>
            {dayProblem ? "Pick a day to replay your latch." : "Enter an amount to replay your latch."}
          </ChartState>
        ) : points ? (
          <ChartState kind="empty" className={CHART_HEIGHT}>
            Not enough price history yet. Check back in a little while.
          </ChartState>
        ) : (
          <ChartState kind="loading" className={CHART_HEIGHT}>
            Loading SOL prices
          </ChartState>
        )}
      </div>
    </section>
  );
}
