"use client";

import { useId } from "react";

export interface FlatlineChartProps {
  market: number[];
  heldValue: number;
  latchIndex: number;
  heldLabel: string;
  marketLabel?: string;
  latchCaption?: string;
  height?: number;
  formatAxis?: (value: number) => string;
  bottomInset?: number;
}

const PAD_X = 24;
const PAD_Y = 26;

// Signature chart: the market line moves, the latched value holds flat from the latch point.
export function FlatlineChart({
  market,
  heldValue,
  latchIndex,
  heldLabel,
  marketLabel,
  latchCaption,
  height = 360,
  formatAxis = (v) => `$${Math.round(v)}`,
  bottomInset = 0,
}: FlatlineChartProps) {
  const id = useId();
  const width = 900;
  const plotBottom = height - PAD_Y - bottomInset;
  const values = market.concat(heldValue);
  const rawLo = Math.min(...values);
  const rawHi = Math.max(...values);
  const span = Math.max(rawHi - rawLo, rawHi * 0.04);
  const lo = rawLo - span * 0.18;
  const hi = rawHi + span * 0.18;

  const x = (i: number) => PAD_X + (i * (width - 2 * PAD_X)) / Math.max(market.length - 1, 1);
  const y = (v: number) => plotBottom - ((v - lo) / (hi - lo)) * (plotBottom - PAD_Y);
  const line = (points: number[], start = 0) =>
    points.map((v, i) => `${i ? "L" : "M"}${x(i + start).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");

  const clampedLatch = Math.min(Math.max(latchIndex, 0), market.length - 1);
  const held = [...market.slice(0, clampedLatch), ...market.slice(clampedLatch).map(() => heldValue)];
  const heldLabelLeft = ((x(clampedLatch) + width - PAD_X) / 2 / width) * 100;
  const ticks = [0, 1, 2, 3].map((t) => lo + ((hi - lo) * (t + 0.5)) / 4);
  const last = market[market.length - 1];
  const heldY = (y(heldValue) / height) * 100;
  const marketY = (y(last) / height) * 100;

  return (
    <div className="relative h-full w-full overflow-hidden rounded-[24px] bg-card">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="block h-full w-full" role="img" aria-labelledby={id}>
        <title id={id}>{`${heldLabel}. ${marketLabel ?? ""}`}</title>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD_X} x2={width - PAD_X} y1={y(t)} y2={y(t)} stroke="#e2e1da" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          </g>
        ))}
        <line
          x1={x(clampedLatch)}
          x2={x(clampedLatch)}
          y1={PAD_Y - 6}
          y2={plotBottom}
          stroke="#cfcec7"
          strokeDasharray="3 5"
          vectorEffect="non-scaling-stroke"
        />
        <path d={line(market)} fill="none" stroke="#8f8e86" strokeWidth={2.2} vectorEffect="non-scaling-stroke" />
        <path d={line(held)} fill="none" stroke="var(--color-forest)" strokeWidth={3.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {ticks.map((t) => (
        <span key={t} className="tabular pointer-events-none absolute right-6 -translate-y-full pb-1 text-xs font-medium text-muted" style={{ top: `${(y(t) / height) * 100}%` }}>
          {formatAxis(t)}
        </span>
      ))}
      {latchCaption && (
        <span className="pointer-events-none absolute top-3 text-xs font-medium text-muted" style={{ left: `calc(${(x(clampedLatch) / width) * 100}% + 8px)` }}>
          {latchCaption}
        </span>
      )}
      <span
        className="tabular pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-forest px-3 py-1.5 font-display text-sm font-medium text-paper shadow-[0_6px_16px_-6px_rgba(15,61,48,.45)]"
        style={{ top: `${heldY}%`, left: `${heldLabelLeft}%` }}
      >
        {heldLabel}
      </span>
      {marketLabel && (
        <span
          className="tabular pointer-events-none absolute right-20 -translate-y-1/2 whitespace-nowrap rounded-full bg-paper px-3 py-1.5 text-[13px] font-medium text-ink-2 shadow-[0_0_0_1px_var(--color-line),0_6px_14px_-8px_rgba(0,0,0,.25)]"
          style={{ top: `${Math.min(Math.max(marketY, 8), 100 - ((bottomInset + PAD_Y) / height) * 100 - 4)}%` }}
        >
          {marketLabel}
        </span>
      )}
    </div>
  );
}
