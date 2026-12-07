"use client";

import { useEffect, useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { TokenLogo } from "./kit";
import { ChartState } from "./state-panel";
import { fetchGauge, type GaugeJson } from "@/lib/client/gauge";
import { mixSeries, sameValues, useTween, useTweenedNumber } from "@/lib/client/motion";
import { chanceText, gaugeHeadline, strikeText } from "@/lib/events/gauge";

const REFRESH_MS = 60_000;

// Chart units are roughly pixels at the desktop width; the SVG stretches to fill its box.
const W = 600;
const H = 220;
const PAD_L = 16;
const PAD_R = 46;
const PAD_T = 40;
const PAD_B = 30;
const PLOT_W = W - PAD_L - PAD_R;
const PLOT_BOTTOM = H - PAD_B;
const PLOT_H = PLOT_BOTTOM - PAD_T;
const Y_TICKS = [0, 50, 100];

const clockFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const shortDayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

type Available = Extract<GaugeJson, { available: true }>;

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

// Labels closer than this share of the width would crowd each other on a phone.
const MIN_TICK_GAP_PERCENT = 13;

// A round step for the price labels ($1, $2, $5, $10 and so on), as fine as the width allows.
function niceStep(span: number): number {
  const raw = span / 6;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  let step = (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
  while ((step / span) * (PLOT_W / W) * 100 < MIN_TICK_GAP_PERCENT) step *= 2;
  return step;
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

// Where the curve sits at `at`, by straight lines between strikes. Null off either end of the ladder.
function curveAt(xs: readonly number[], ys: readonly number[], at: number): number | null {
  for (let i = 1; i < xs.length; i++) {
    if (at >= xs[i - 1] && at <= xs[i]) return xs[i] === xs[i - 1] ? ys[i] : ys[i - 1] + ((ys[i] - ys[i - 1]) * (at - xs[i - 1])) / (xs[i] - xs[i - 1]);
  }
  return null;
}

const dollars = (microUsd: string) => Number(BigInt(microUsd)) / 1e6;

function frameOf(gauge: Available): Frame {
  const xs = gauge.points.map((p) => dollars(p.strikeMicroUsd));
  const ys = gauge.points.map((p) => p.belowPercent);
  const price = gauge.price ? dollars(gauge.price) : null;
  const rawLo = Math.min(xs[0], price ?? xs[0]);
  const rawHi = Math.max(xs[xs.length - 1], price ?? xs[0]);
  const pad = Math.max(rawHi - rawLo, 1) * 0.04;
  return { xs, ys, lo: rawLo - pad, hi: rawHi + pad };
}

function Chart({ gauge }: { gauge: Available }) {
  const titleId = useId();
  const target = useMemo(() => frameOf(gauge), [gauge]);
  const { xs, ys, lo, hi } = useTween(target, sameFrame, mixFrame);
  const price = gauge.price ? dollars(gauge.price) : null;
  const shownPrice = useTweenedNumber(price ?? 0);
  const [active, setActive] = useState<number | null>(null);
  // A new ladder can have fewer strikes; never point past its end.
  const index = active === null ? null : Math.min(active, gauge.points.length - 1);

  const x = (v: number) => PAD_L + ((v - lo) / (hi - lo)) * PLOT_W;
  const y = (percent: number) => PLOT_BOTTOM - (percent / 100) * PLOT_H;
  const line = xs.map((v, i) => `${i ? "L" : "M"}${x(v).toFixed(1)} ${y(ys[i]).toFixed(1)}`).join(" ");
  const area = xs.length ? `${line} L${x(xs[xs.length - 1]).toFixed(1)} ${PLOT_BOTTOM} L${x(xs[0]).toFixed(1)} ${PLOT_BOTTOM} Z` : "";

  const step = niceStep(hi - lo);
  const ticks: number[] = [];
  const first = Math.ceil(lo / step) * step;
  // Each label is counted from the first, rounded to the cent, so float steps never drift.
  for (let i = 0, t = first; t <= hi; i++, t = Math.round((first + i * step) * 100) / 100) {
    // Labels hard against either edge would be clipped.
    const at = (x(t) / W) * 100;
    if (at > 5 && at < 92) ticks.push(t);
  }

  // The pointer picks the strike nearest it along the price axis, so nobody has to land on the line.
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = lo + (((event.clientX - box.left) / box.width) * W - PAD_L) / PLOT_W * (hi - lo);
    let best = 0;
    gauge.points.forEach((p, i) => {
      if (Math.abs(dollars(p.strikeMicroUsd) - at) < Math.abs(dollars(gauge.points[best].strikeMicroUsd) - at)) best = i;
    });
    setActive(best);
  };

  const nearestPrice = () => {
    if (price === null) return Math.floor(gauge.points.length / 2);
    let best = 0;
    gauge.points.forEach((p, i) => {
      if (Math.abs(dollars(p.strikeMicroUsd) - price) < Math.abs(dollars(gauge.points[best].strikeMicroUsd) - price)) best = i;
    });
    return best;
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = gauge.points.length - 1;
    const from = index ?? nearestPrice();
    const next =
      event.key === "ArrowLeft" ? Math.max(0, from - 1) : event.key === "ArrowRight" ? Math.min(last, from + 1) : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
  };

  const point = index === null ? null : gauge.points[index];
  const pointX = point ? (x(dollars(point.strikeMicroUsd)) / W) * 100 : 0;
  const pointY = point ? (y(point.belowPercent) / H) * 100 : 0;
  const readout = point ? `${chanceText(point.belowPercent)} chance SOL closes below ${strikeText(BigInt(point.strikeMicroUsd))}` : "";
  const priceX = price === null ? null : Math.min(Math.max((x(shownPrice) / W) * 100, 0), 100);
  const priceAt = price === null ? null : curveAt(xs, ys, shownPrice);

  return (
    <div className="mt-4">
      <div
        tabIndex={0}
        role="group"
        aria-labelledby={titleId}
        aria-describedby={`${titleId}-hint`}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={(event) => event.pointerType === "mouse" && setActive(null)}
        onFocus={() => setActive((current) => current ?? nearestPrice())}
        onBlur={() => setActive(null)}
        onKeyDown={onKey}
        className="relative h-[200px] touch-pan-y select-none rounded-[18px] bg-card focus-visible:outline-offset-2 sm:h-[220px]"
      >
        <span id={titleId} className="sr-only">
          Chance SOL closes below each price, from Kalshi. {gauge.points.map((p) => `${strikeText(BigInt(p.strikeMicroUsd))}: ${chanceText(p.belowPercent)}`).join(", ")}.
        </span>
        <span id={`${titleId}-hint`} className="sr-only">
          Use the left and right arrow keys to read each price.
        </span>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" className="block h-full w-full">
          {Y_TICKS.map((t) => (
            <line key={t} x1={PAD_L} x2={W - 12} y1={y(t)} y2={y(t)} stroke="var(--color-grid)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {priceX !== null && (
            <line
              x1={x(shownPrice)}
              x2={x(shownPrice)}
              y1={PAD_T - 8}
              y2={PLOT_BOTTOM}
              stroke="var(--color-chart-market)"
              strokeDasharray="3 4"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <path d={area} fill="var(--color-forest)" fillOpacity={0.07} />
          <path d={line} fill="none" stroke="var(--color-forest)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {point && (
            <line
              x1={x(dollars(point.strikeMicroUsd))}
              x2={x(dollars(point.strikeMicroUsd))}
              y1={PAD_T - 8}
              y2={PLOT_BOTTOM}
              stroke="var(--color-ink-2)"
              strokeOpacity={0.35}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        {Y_TICKS.map((t) => (
          <span
            key={t}
            aria-hidden="true"
            className="tabular pointer-events-none absolute right-3 -translate-y-full pb-0.5 text-xs font-medium text-muted"
            style={{ top: `${(y(t) / H) * 100}%` }}
          >
            {t}%
          </span>
        ))}
        {ticks.map((t) => (
          <span
            key={t}
            aria-hidden="true"
            className="tabular pointer-events-none absolute bottom-2 -translate-x-1/2 text-xs font-medium text-muted"
            style={{ left: `${(x(t) / W) * 100}%` }}
          >
            ${t % 1 === 0 ? t : t.toFixed(2)}
          </span>
        ))}

        {priceX !== null && gauge.price && (
          <span
            aria-hidden="true"
            className="tabular pointer-events-none absolute top-2.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-paper px-2.5 py-1 text-xs font-medium text-ink-2 shadow-pill"
            style={{ left: `clamp(3.5rem, ${priceX}%, calc(100% - 3.5rem))` }}
          >
            SOL now {strikeText(BigInt(gauge.price))}
          </span>
        )}

        {priceX !== null && priceAt !== null && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-paper ring-2 ring-chart-market"
            style={{ left: `${priceX}%`, top: `${(y(priceAt) / H) * 100}%` }}
          />
        )}

        {point && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-forest ring-2 ring-paper"
              style={{ left: `${pointX}%`, top: `${pointY}%` }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute z-10 whitespace-nowrap rounded-[12px] bg-paper px-3 py-2 shadow-float"
              style={{
                left: `clamp(4.5rem, ${pointX}%, calc(100% - 4.5rem))`,
                top: `${pointY}%`,
                transform: `translate(-50%, ${pointY < 45 ? "14px" : "calc(-100% - 14px)"})`,
              }}
            >
              <span className="tabular block font-display text-[17px] leading-tight font-medium text-ink">{chanceText(point.belowPercent)}</span>
              <span className="tabular block text-xs text-muted">chance below {strikeText(BigInt(point.strikeMicroUsd))}</span>
            </span>
          </>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {readout}
      </p>
    </div>
  );
}

// The SOL Fear Gauge: where traders on Kalshi think SOL closes, as one curve of the chance it closes
// below each price. Hidden whenever Kalshi cannot be read, like the odds above it.
export function FearGauge({ now }: { now: number | null }) {
  const gauge = useGauge();
  if (gauge === null) {
    return (
      <ChartState kind="loading" className="h-[340px]">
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
    <article aria-labelledby="fear-gauge-title" className="lift rounded-[20px] bg-paper p-[18px] shadow-panel md:p-[22px]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id="fear-gauge-title" className="font-display text-[19px] leading-tight font-medium tracking-[-0.015em]">
          SOL Fear Gauge
        </h3>
        <time dateTime={gauge.closesAt} className="tabular text-[13px] text-muted">
          Closes {clockFormat.format(closesAt)} {day}
        </time>
      </div>
      <p className="mt-2 max-w-[440px] text-[15px] leading-snug text-ink">{headline}</p>
      <Chart gauge={gauge} />
      <p className="mt-3 flex items-center gap-2 border-t border-line pt-3 text-xs leading-relaxed text-muted">
        <TokenLogo name="kalshi" size={20} />
        <span>
          From{" "}
          <a
            href={gauge.url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink"
          >
            Kalshi
            <span className="sr-only"> (opens in a new tab)</span>
          </a>{" "}
          odds for the close. Market odds, not advice.
        </span>
      </p>
    </article>
  );
}
