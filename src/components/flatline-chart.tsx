"use client";

import { useId, useMemo, useState, type PointerEvent, type ReactNode } from "react";
import { mixSeries, sameValues, useTween } from "@/lib/client/motion";

export interface FlatlineChartProps {
  market: number[];
  heldValue: number;
  latchIndex: number;
  // Plain text for the chart's accessible name. The pills show `heldPill` / `marketPill` when given,
  // so their figures can count to new values.
  heldLabel: string;
  marketLabel?: string;
  heldPill?: ReactNode;
  marketPill?: ReactNode;
  latchCaption?: string;
  height?: number;
  formatAxis?: (value: number) => string;
  bottomInset?: number;
  // Formats a value for the drag-to-read tooltip. Left out, the chart has no tooltip.
  formatValue?: (value: number) => string;
  // Names for the two lines in the tooltip.
  heldName?: string;
  marketName?: string;
}

const PAD_X = 24;
const PAD_Y = 26;

// Everything that moves when the data changes. The latch point is a fraction of the width, so it
// glides even when the number of points changes.
type Frame = { market: readonly number[]; held: number; latch: number; lo: number; hi: number };

function sameFrame(a: Frame, b: Frame): boolean {
  return (
    a === b ||
    (Object.is(a.held, b.held) && Object.is(a.latch, b.latch) && Object.is(a.lo, b.lo) && Object.is(a.hi, b.hi) && sameValues(a.market, b.market))
  );
}

function mixFrame(from: Frame, to: Frame, t: number): Frame {
  const mix = (a: number, b: number) => a + (b - a) * t;
  return {
    market: mixSeries(from.market, to.market, t),
    held: mix(from.held, to.held),
    latch: mix(from.latch, to.latch),
    lo: mix(from.lo, to.lo),
    hi: mix(from.hi, to.hi),
  };
}

function frameOf(market: number[], heldValue: number, latchIndex: number): Frame {
  const values = market.concat(heldValue);
  const rawLo = Math.min(...values);
  const rawHi = Math.max(...values);
  const span = Math.max(rawHi - rawLo, rawHi * 0.04);
  const last = Math.max(market.length - 1, 1);
  return {
    market,
    held: heldValue,
    latch: Math.min(Math.max(latchIndex, 0), last) / last,
    lo: rawLo - span * 0.18,
    hi: rawHi + span * 0.18,
  };
}

// Signature chart: the market line moves, the latched value holds flat from the latch point.
// A new range, amount or date morphs the line into place instead of redrawing it.
export function FlatlineChart({
  market,
  heldValue,
  latchIndex,
  heldLabel,
  marketLabel,
  heldPill,
  marketPill,
  latchCaption,
  height = 360,
  formatAxis = (v) => `$${Math.round(v)}`,
  bottomInset = 0,
  formatValue,
  heldName = "Latched",
  marketName = "Market",
}: FlatlineChartProps) {
  const id = useId();
  const fade = `${id}-fade`;
  // The point under the pointer while the user drags across the chart, as an index into the market.
  const [scrub, setScrub] = useState<number | null>(null);
  const target = useMemo(() => frameOf(market, heldValue, latchIndex), [market, heldValue, latchIndex]);
  const { market: points, held, latch, lo, hi } = useTween(target, sameFrame, mixFrame);

  const width = 900;
  const plotBottom = height - PAD_Y - bottomInset;
  const plotWidth = width - 2 * PAD_X;
  const x = (i: number) => PAD_X + (i * plotWidth) / Math.max(points.length - 1, 1);
  const y = (v: number) => plotBottom - ((v - lo) / (hi - lo)) * (plotBottom - PAD_Y);
  const latchX = PAD_X + latch * plotWidth;

  const marketPath = points.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  // The held line follows the market up to the latch point, then runs flat at the held value.
  const before = points.flatMap((v, i) => (x(i) < latchX - 0.05 ? [`${x(i).toFixed(1)} ${y(v).toFixed(1)}`] : []));
  const heldPath = [...before, `${latchX.toFixed(1)} ${y(held).toFixed(1)}`, `${(width - PAD_X).toFixed(1)} ${y(held).toFixed(1)}`]
    .map((point, i) => `${i ? "L" : "M"}${point}`)
    .join(" ");

  const heldLabelLeft = ((latchX + width - PAD_X) / 2 / width) * 100;
  const ticks = [0, 1, 2, 3].map((t) => (t + 0.5) / 4);
  const heldY = (y(held) / height) * 100;
  const marketY = (y(points[points.length - 1] ?? held) / height) * 100;
  const areaPath = `M${latchX.toFixed(1)} ${y(held).toFixed(1)} L${(width - PAD_X).toFixed(1)} ${y(held).toFixed(1)} L${(width - PAD_X).toFixed(1)} ${plotBottom} L${latchX.toFixed(1)} ${plotBottom} Z`;

  const onScrub = (event: PointerEvent<HTMLDivElement>) => {
    if (!formatValue || points.length < 2) return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = ((event.clientX - box.left) / box.width) * width;
    const index = Math.round(((at - PAD_X) / plotWidth) * (points.length - 1));
    setScrub(Math.min(Math.max(index, 0), points.length - 1));
  };
  const scrubX = scrub === null ? 0 : x(scrub);
  const scrubMarket = scrub === null ? 0 : points[scrub];
  const scrubHeld = scrub === null || scrubX < latchX - 0.05 ? null : held;

  return (
    <div
      className={`relative h-full w-full overflow-hidden ${formatValue ? "cursor-crosshair touch-pan-y select-none" : ""}`}
      onPointerMove={onScrub}
      onPointerDown={onScrub}
      onPointerLeave={() => setScrub(null)}
      onPointerCancel={() => setScrub(null)}
    >
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="block h-full w-full" role="img" aria-labelledby={id}>
        <title id={id}>{`${heldLabel}. ${marketLabel ?? ""}`}</title>
        <defs>
          <linearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#cdeedd" stopOpacity=".75" />
            <stop offset="1" stopColor="#cdeedd" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => {
          const tickY = plotBottom - t * (plotBottom - PAD_Y);
          return <line key={t} x1={PAD_X} x2={width - PAD_X} y1={tickY} y2={tickY} stroke="var(--color-grid)" strokeWidth={1} vectorEffect="non-scaling-stroke" />;
        })}
        <line
          x1={latchX}
          x2={latchX}
          y1={PAD_Y - 6}
          y2={plotBottom}
          stroke="var(--color-chart-guide)"
          strokeDasharray="3 5"
          vectorEffect="non-scaling-stroke"
        />
        <path d={areaPath} fill={`url(#${fade})`} className="motion-safe:animate-[fade-in_600ms_var(--ease-out-expo)_both]" />
        <path d={marketPath} fill="none" stroke="var(--color-chart-market)" strokeWidth={1.8} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <path d={heldPath} fill="none" stroke="var(--color-forest)" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute size-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-forest shadow-[0_0_0_3px_var(--color-paper)] before:absolute before:-inset-[7px] before:rounded-full before:bg-forest before:opacity-20 motion-safe:before:animate-[glow_2.4s_ease-in-out_infinite]"
        style={{ top: `${heldY}%`, left: `${((width - PAD_X) / width) * 100}%` }}
      />
      {ticks.map((t) => {
        const tickY = plotBottom - t * (plotBottom - PAD_Y);
        // An axis label sitting under the held pill (on narrow charts the pill reaches the right
        // edge) steps aside; the pill already states that value. Chart units are about one pixel.
        const underPill = heldLabelLeft > 50 && tickY > y(held) - 17 && tickY - 18 < y(held) + 17;
        return (
          <span
            key={t}
            aria-hidden="true"
            className={`tabular pointer-events-none absolute right-2.5 mt-[-3px] -translate-y-full rounded-md bg-paper/90 px-1.5 py-px text-[11px] font-medium text-decor transition-opacity duration-200 motion-reduce:transition-none ${underPill ? "opacity-0" : ""}`}
            style={{ top: `${(tickY / height) * 100}%` }}
          >
            {formatAxis(lo + (hi - lo) * t)}
          </span>
        );
      })}
      {latchCaption && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1 text-[11.5px] font-medium whitespace-nowrap text-muted"
          style={{ left: `calc(${(latchX / width) * 100}% + 8px)` }}
        >
          {latchCaption}
        </span>
      )}
      <span
        aria-hidden="true"
        className={`tabular pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-forest px-[11px] py-[5px] font-display text-[13.5px] font-medium whitespace-nowrap text-paper shadow-held transition-opacity duration-300 ${scrub !== null ? "opacity-0" : ""}`}
        style={{ top: `${heldY}%`, left: `${heldLabelLeft}%` }}
      >
        {heldPill ?? heldLabel}
      </span>
      {marketLabel && (
        <span
          aria-hidden="true"
          className={`tabular pointer-events-none absolute right-16 -translate-y-1/2 rounded-full bg-paper px-2.5 py-1 text-[12.5px] font-medium whitespace-nowrap text-ink-2 shadow-pill transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none ${scrub !== null ? "opacity-0" : ""}`}
          style={{ top: `${Math.min(Math.max(marketY, 8), 100 - ((bottomInset + PAD_Y) / height) * 100 - 4)}%` }}
        >
          {marketPill ?? marketLabel}
        </span>
      )}
      {scrub !== null && formatValue && (
        <>
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-ink" style={{ left: `${(scrubX / width) * 100}%` }} />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute size-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-paper shadow-[0_0_0_2px_var(--color-ink)]"
            style={{ left: `${(scrubX / width) * 100}%`, top: `${(y(scrubMarket) / height) * 100}%` }}
          />
          <span
            aria-hidden="true"
            className="tabular pointer-events-none absolute top-1 -translate-x-1/2 rounded-xl bg-ink px-2.5 py-[7px] text-xs leading-snug whitespace-nowrap text-white shadow-[0_10px_24px_-10px_rgba(0,0,0,.5)]"
            style={{ left: `clamp(70px, ${(scrubX / width) * 100}%, calc(100% - 70px))` }}
          >
            {scrubHeld !== null && (
              <span className="block">
                {heldName} <b className="font-semibold text-mint">{formatValue(scrubHeld)}</b>
              </span>
            )}
            <span className="block text-[#bdbcb4]">
              {marketName} <b className="font-semibold text-white">{formatValue(scrubMarket)}</b>
            </span>
          </span>
        </>
      )}
    </div>
  );
}
