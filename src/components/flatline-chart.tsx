"use client";

import { useId, useMemo, type ReactNode } from "react";
import { mixSeries, useTween } from "@/lib/client/motion";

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
}

const PAD_X = 24;
const PAD_Y = 26;

// Everything that moves when the data changes. The latch point is a fraction of the width, so it
// glides even when the number of points changes.
type Frame = { market: readonly number[]; held: number; latch: number; lo: number; hi: number };

function sameFrame(a: Frame, b: Frame): boolean {
  return (
    a.held === b.held &&
    a.latch === b.latch &&
    a.lo === b.lo &&
    a.hi === b.hi &&
    a.market.length === b.market.length &&
    a.market.every((value, i) => value === b.market[i])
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
}: FlatlineChartProps) {
  const id = useId();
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

  return (
    <div className="relative h-full w-full overflow-hidden rounded-[24px] bg-card">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="block h-full w-full" role="img" aria-labelledby={id}>
        <title id={id}>{`${heldLabel}. ${marketLabel ?? ""}`}</title>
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
        <path d={marketPath} fill="none" stroke="var(--color-chart-market)" strokeWidth={2.2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <path d={heldPath} fill="none" stroke="var(--color-forest)" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {ticks.map((t) => {
        const tickY = plotBottom - t * (plotBottom - PAD_Y);
        // An axis label sitting under the held pill (on narrow charts the pill reaches the right
        // edge) steps aside; the pill already states that value. Chart units are about one pixel.
        const underPill = heldLabelLeft > 50 && tickY > y(held) - 17 && tickY - 18 < y(held) + 17;
        return (
          <span
            key={t}
            aria-hidden="true"
            className={`tabular pointer-events-none absolute right-6 -translate-y-full pb-1 text-xs font-medium text-muted transition-opacity duration-200 motion-reduce:transition-none ${underPill ? "opacity-0" : ""}`}
            style={{ top: `${(tickY / height) * 100}%` }}
          >
            {formatAxis(lo + (hi - lo) * t)}
          </span>
        );
      })}
      {latchCaption && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-3 text-xs font-medium whitespace-nowrap text-muted"
          style={{ left: `calc(${(latchX / width) * 100}% + 8px)` }}
        >
          {latchCaption}
        </span>
      )}
      <span
        aria-hidden="true"
        className="tabular pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-forest px-3 py-1.5 font-display text-sm font-medium text-paper shadow-[0_6px_16px_-6px_rgba(15,61,48,.45)]"
        style={{ top: `${heldY}%`, left: `${heldLabelLeft}%` }}
      >
        {heldPill ?? heldLabel}
      </span>
      {marketLabel && (
        <span
          aria-hidden="true"
          className="tabular pointer-events-none absolute right-20 -translate-y-1/2 whitespace-nowrap rounded-full bg-paper px-3 py-1.5 text-[13px] font-medium text-ink-2 shadow-pill transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none"
          style={{ top: `${Math.min(Math.max(marketY, 8), 100 - ((bottomInset + PAD_Y) / height) * 100 - 4)}%` }}
        >
          {marketPill ?? marketLabel}
        </span>
      )}
    </div>
  );
}
