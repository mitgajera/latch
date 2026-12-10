"use client";

import { useEffect, useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Figure } from "./figure";
import { PanelHead, Tag, TokenLogo, panel } from "./kit";
import { ChartState } from "./state-panel";
import { fetchGauge, type GaugeJson } from "@/lib/client/gauge";
import { mixSeries, sameValues, useTween, useTweenedNumber } from "@/lib/client/motion";
import { chanceText, gaugeHeadline, strikeText } from "@/lib/events/gauge";

const REFRESH_MS = 60_000;

// Chart units are roughly pixels at the desktop width; the SVG stretches to fill its box.
const W = 320;
const H = 130;
const BASE = H - 4;
const TOP = 6;
// How far either side of the price the curve reaches, as a share of the price.
const WINDOW = 0.12;
// Where the reading starts: the strike nearest this share of the price.
const FIRST_PICK = 0.95;

const clockFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const shortDayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

type Available = Extract<GaugeJson, { available: true }>;
type Point = Available["points"][number];

function useGauge(): GaugeJson | null {
  const [gauge, setGauge] = useState<GaugeJson | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => fetchGauge(controller.signal).then((next) => !controller.signal.aborted && setGauge(next));
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);
  return gauge;
}

function localDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// "today", "tomorrow" or "on Dec 11", in the viewer's own time zone.
function dayWord(at: number, now: number): string {
  if (localDay(at) === localDay(now)) return "today";
  const today = new Date(now);
  if (localDay(at) === localDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime())) return "tomorrow";
  return `on ${shortDayFormat.format(at)}`;
}

// Everything that moves when the market reprices: the curve and the price range under it.
type Frame = { xs: readonly number[]; ys: readonly number[]; lo: number; hi: number };

const sameFrame = (a: Frame, b: Frame) =>
  a === b || (Object.is(a.lo, b.lo) && Object.is(a.hi, b.hi) && sameValues(a.xs, b.xs) && sameValues(a.ys, b.ys));

const mixFrame = (from: Frame, to: Frame, t: number): Frame => ({
  xs: mixSeries(from.xs, to.xs, t),
  ys: mixSeries(from.ys, to.ys, t),
  lo: from.lo + (to.lo - from.lo) * t,
  hi: from.hi + (to.hi - from.hi) * t,
});

const dollars = (microUsd: string) => Number(BigInt(microUsd)) / 1e6;

// The strikes near the price, where the market is unsure, rather than the flat far ends of the ladder.
function windowed(gauge: Available): Point[] {
  const price = gauge.price ? dollars(gauge.price) : null;
  if (price === null) return gauge.points;
  const near = gauge.points.filter((p) => Math.abs(dollars(p.strikeMicroUsd) - price) <= price * WINDOW);
  return near.length >= 2 ? near : gauge.points;
}

function frameOf(points: readonly Point[], price: number | null): Frame {
  const xs = points.map((p) => dollars(p.strikeMicroUsd));
  const ys = points.map((p) => p.belowPercent);
  const lo = Math.min(xs[0], price ?? xs[0]);
  const hi = Math.max(xs[xs.length - 1], price ?? xs[0]);
  return { xs, ys, lo, hi: hi > lo ? hi : lo + 1 };
}

function nearest(points: readonly Point[], at: number): number {
  let best = 0;
  points.forEach((p, i) => {
    if (Math.abs(dollars(p.strikeMicroUsd) - at) < Math.abs(dollars(points[best].strikeMicroUsd) - at)) best = i;
  });
  return best;
}

// The big reading: a tenth of a percent under 10%, whole percents above.
function bigChance(percent: number): string {
  return `${percent < 10 ? percent.toFixed(1) : Math.round(percent)}%`;
}

function Chevron({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true" className="size-2.5 fill-none stroke-chart-market stroke-[1.6]" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

// Drag or use the arrow keys to read the chance at each strike the market lists.
function Gauge({ gauge, day }: { gauge: Available; day: string }) {
  const fadeId = useId();
  const points = useMemo(() => windowed(gauge), [gauge]);
  const price = gauge.price ? dollars(gauge.price) : null;
  const target = useMemo(() => frameOf(points, price), [points, price]);
  const { xs, ys, lo, hi } = useTween(target, sameFrame, mixFrame);
  const shownPrice = useTweenedNumber(price ?? 0);
  const [picked, setPicked] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const first = price === null ? Math.floor(points.length / 2) : nearest(points, price * FIRST_PICK);
  const index = Math.min(picked ?? first, points.length - 1);
  const point = points[index];

  const x = (v: number) => ((v - lo) / (hi - lo)) * W;
  const y = (percent: number) => BASE - (percent / 100) * (BASE - TOP);
  const path = (n: number) =>
    xs
      .slice(0, n)
      .map((v, i) => `${i ? "L" : "M"}${x(v).toFixed(1)} ${y(ys[i]).toFixed(1)}`)
      .join(" ");
  const line = path(xs.length);
  const area = xs.length ? `${line} L${x(xs[xs.length - 1]).toFixed(1)} ${BASE} L${x(xs[0]).toFixed(1)} ${BASE} Z` : "";
  const pickX = x(dollars(point.strikeMicroUsd));
  const pickY = y(point.belowPercent);
  const shade = xs.length ? `${path(Math.min(index + 1, xs.length))} L${pickX.toFixed(1)} ${BASE} L${x(xs[0]).toFixed(1)} ${BASE} Z` : "";
  const nowX = price === null ? null : x(shownPrice);
  const strike = strikeText(BigInt(point.strikeMicroUsd));

  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width) return;
    setPicked(nearest(points, lo + ((event.clientX - box.left) / box.width) * (hi - lo)));
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = points.length - 1;
    const step = event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1 : event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : 0;
    const next = step ? Math.min(last, Math.max(0, index + step)) : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (next === null) return;
    event.preventDefault();
    setPicked(next);
  };

  return (
    <>
      <p className="flex flex-wrap items-baseline gap-2.5 text-[13.5px] text-ink-2">
        <span className="tabular font-display text-[36px] leading-none font-medium tracking-[-0.03em] whitespace-nowrap text-ink">
          <Figure value={point.belowPercent} format={bigChance} animate="roll" />
        </span>
        <span>
          chance SOL closes below <b className="tabular font-semibold">{strike}</b> {day}
        </span>
      </p>
      <div
        tabIndex={0}
        role="slider"
        aria-label="Price to check"
        aria-valuemin={dollars(points[0].strikeMicroUsd)}
        aria-valuemax={dollars(points[points.length - 1].strikeMicroUsd)}
        aria-valuenow={dollars(point.strikeMicroUsd)}
        aria-valuetext={`${chanceText(point.belowPercent)} chance below ${strike}`}
        data-drag={dragging || undefined}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
          pick(event);
        }}
        onPointerMove={(event) => dragging && pick(event)}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onKeyDown={onKey}
        className="group relative mt-2.5 h-[150px] cursor-ew-resize touch-none select-none focus-visible:outline-offset-[6px]"
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
          <defs>
            <linearGradient id={fadeId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--color-sky)" stopOpacity="1" />
              <stop offset="1" stopColor="var(--color-sky)" stopOpacity=".25" />
            </linearGradient>
          </defs>
          <line x1={0} x2={W} y1={BASE} y2={BASE} stroke="var(--color-chart-guide)" vectorEffect="non-scaling-stroke" />
          <path d={area} fill={`url(#${fadeId})`} />
          <path d={shade} fill="rgba(21,48,111,.16)" />
          <path d={line} fill="none" stroke="var(--color-sky-ink)" strokeWidth={2.2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {nowX !== null && <line x1={nowX} x2={nowX} y1={4} y2={BASE} stroke="var(--color-decor)" strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />}
          <line x1={pickX} x2={pickX} y1={pickY} y2={BASE} stroke="var(--color-ink)" vectorEffect="non-scaling-stroke" />
        </svg>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink shadow-[0_0_0_3px_#fff,0_4px_10px_rgba(0,0,0,.25)] transition-transform duration-200 ease-spring group-data-drag:scale-125"
          style={{ left: `${(pickX / W) * 100}%`, top: `${(pickY / H) * 100}%` }}
        />
        {nowX !== null && gauge.price && (
          <span
            aria-hidden="true"
            className="tabular pointer-events-none absolute -bottom-[18px] -translate-x-1/2 text-[11px] whitespace-nowrap text-muted"
            style={{ left: `${(nowX / W) * 100}%` }}
          >
            now {strikeText(BigInt(gauge.price))}
          </span>
        )}
        <span
          aria-hidden="true"
          className="tabular pointer-events-none absolute inline-flex -translate-x-1/2 -translate-y-[calc(100%+14px)] items-center gap-0.5 rounded-full bg-ink px-1.5 py-1 text-xs font-semibold whitespace-nowrap text-white shadow-[0_8px_18px_-8px_rgba(0,0,0,.45)] transition-transform duration-200 ease-spring group-data-drag:-translate-y-[calc(100%+18px)] group-data-drag:scale-[1.06]"
          style={{ left: `${(pickX / W) * 100}%`, top: `${(pickY / H) * 100}%` }}
        >
          <Chevron d="M6.5 2 3.5 5l3 3" />
          {strike}
          <Chevron d="m3.5 2 3 3-3 3" />
        </span>
      </div>
    </>
  );
}

// "today's close", "tomorrow's close" or "the Dec 11 close".
function closeWords(day: string): string {
  if (day === "today") return "today's close";
  if (day === "tomorrow") return "tomorrow's close";
  return `the ${day.replace(/^on /, "")} close`;
}

// The SOL Fear Gauge: where traders think SOL closes, as one curve of the chance it closes below each
// price, from Kalshi or, when Kalshi cannot be read, Polymarket. Hidden only when neither answers.
export function FearGauge({ now }: { now: number | null }) {
  const gauge = useGauge();
  if (gauge === null) {
    return (
      <ChartState kind="loading" className="h-[300px]">
        Reading the market forecast
      </ChartState>
    );
  }
  if (!gauge.available || now === null) return null;
  const closesAt = Date.parse(gauge.closesAt);
  if (!(closesAt > now)) return null;
  const day = dayWord(closesAt, now);
  const points = gauge.points.map((p) => ({ strikeMicroUsd: BigInt(p.strikeMicroUsd), belowPercent: p.belowPercent }));
  const headline = gaugeHeadline(points, gauge.price ? BigInt(gauge.price) : null, day) ?? gauge.headline;

  return (
    <article aria-labelledby="fear-gauge-title" className={`${panel} lift`}>
      <PanelHead title={<span id="fear-gauge-title">SOL Fear Gauge</span>}>
        <Tag>{day}</Tag>
      </PanelHead>
      <p className="sr-only">{headline}</p>
      <Gauge gauge={gauge} day={day} />
      <p className="mt-[26px] flex items-center gap-1.5 text-xs text-muted">
        <TokenLogo name={gauge.source === "Polymarket" ? "polymarket" : "kalshi"} size={20} label />
        <span>
          From{" "}
          <a href={gauge.url} target="_blank" rel="noopener noreferrer" className="underline decoration-line underline-offset-2 hover:decoration-ink">
            {gauge.source}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>{" "}
          odds for {closeWords(day)}, <time dateTime={gauge.closesAt}>{clockFormat.format(closesAt)}</time>. Market odds, not advice.
        </span>
      </p>
    </article>
  );
}
