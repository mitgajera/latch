"use client";

import { useEffect, useId, useMemo, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from "react";

// Home's latched chart: the market value of the same SOL as a thin line, the protected value as a
// flat forest line from the moment of the latch with a soft mint fade under it, and the values on
// quiet labels inside the plot. Time runs left to right.

export interface LatchChartProps {
  // [time in ms, SOL price in dollars], oldest first, the live price last.
  points: [number, number][];
  sol: number;
  held: number;
  // The SOL price the latch locked, so the market line passes exactly where the protected one starts.
  entryPrice: number;
  since: number | null;
  height: number;
  rangeKey: string;
  heldPill: ReactNode;
  format: (value: number) => string;
  formatTime: (ms: number) => string;
  latchCaption: string | null;
}

// Side and top/bottom margins as shares of the plot, so the lines keep the same proportions at any size.
const PAD_X = 18 / 900;
const PAD_Y = 24 / 280;
const GRID = [0.2, 0.5, 0.8];
// About one drawn point per this many pixels; the samples themselves are untouched.
const PX_PER_POINT = 7;

type P = { x: number; y: number };

// Averages the samples that fall in the same few pixels; the first and last stay exact.
function thin(pts: P[]): P[] {
  if (pts.length <= 2) return pts;
  const out: P[] = [pts[0]];
  let bucket: P[] = [];
  let edge = pts[0].x + PX_PER_POINT;
  for (let i = 1; i < pts.length - 1; i++) {
    if (pts[i].x >= edge && bucket.length) {
      out.push({ x: bucket.reduce((s, p) => s + p.x, 0) / bucket.length, y: bucket.reduce((s, p) => s + p.y, 0) / bucket.length });
      bucket = [];
      edge = pts[i].x + PX_PER_POINT;
    }
    bucket.push(pts[i]);
  }
  if (bucket.length) out.push({ x: bucket.reduce((s, p) => s + p.x, 0) / bucket.length, y: bucket.reduce((s, p) => s + p.y, 0) / bucket.length });
  out.push(pts[pts.length - 1]);
  return out;
}

function line(pts: P[]): string {
  return pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
}

function useWidth(): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

export function LatchChart({ points, sol, held, entryPrice, since, height, rangeKey, heldPill, format, formatTime, latchCaption }: LatchChartProps) {
  const [box, width] = useWidth();
  const [scrub, setScrub] = useState<number | null>(null);
  const fade = `held-fade-${useId()}`;

  const model = useMemo(() => {
    if (width === 0 || points.length < 2) return null;
    const t0 = points[0][0];
    const t1 = points[points.length - 1][0];
    const latchAt = since !== null && since > t0 && since < t1 ? since : null;
    const series = points.map(([t, p]) => ({ t, v: p * sol }));
    if (latchAt !== null) {
      const at = series.findIndex((s) => s.t >= latchAt);
      series.splice(at, 0, { t: latchAt, v: entryPrice * sol });
    }
    const values = series.map((s) => s.v).concat(held);
    const rawLo = Math.min(...values);
    const rawHi = Math.max(...values);
    const spread = Math.max(rawHi - rawLo, rawHi * 0.03);
    const lo = rawLo - spread * 0.2;
    const hi = rawHi + spread * 0.25;
    const px = width * PAD_X;
    const py = height * PAD_Y;
    const x = (t: number) => px + ((t - t0) / (t1 - t0 || 1)) * (width - 2 * px);
    const y = (v: number) => height - py - ((v - lo) / (hi - lo)) * (height - 2 * py);
    const pts = series.map((s) => ({ x: x(s.t), y: y(s.v) }));
    const split = latchAt === null ? -1 : series.findIndex((s) => s.t === latchAt);
    // The latch point itself is always drawn, so the two lines meet there.
    const market = split < 0 ? thin(pts) : [...thin(pts.slice(0, split + 1)), ...thin(pts.slice(split)).slice(1)];
    const xLatch = latchAt === null ? px : x(latchAt);
    return { series, lo, hi, px, py, x, y, market, xLatch, xEnd: width - px, yHeld: y(held), latchAt };
  }, [width, points, sol, held, entryPrice, since, height]);

  if (!model) return <div ref={box} style={{ height }} />;

  const { px, py, market, xLatch, xEnd, yHeld, latchAt } = model;
  const marketNow = model.series[model.series.length - 1].v;
  const yMarket = model.y(marketNow);
  const shortRun = xEnd - xLatch < (220 / 900) * width;
  const marketBelow = yMarket < height * 0.62;
  const lateCaption = xLatch > width * 0.75;

  const scrubbed = scrub === null ? null : model.series[scrub];
  const onPointer = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const at = event.clientX - rect.left;
    let best = 0;
    for (let i = 1; i < model.series.length; i++) {
      if (Math.abs(model.x(model.series[i].t) - at) < Math.abs(model.x(model.series[best].t) - at)) best = i;
    }
    setScrub(best);
  };
  const sx = scrubbed ? model.x(scrubbed.t) : 0;
  const protectedThen = scrubbed && (latchAt === null || scrubbed.t >= latchAt) ? held : null;
  const tipLeft = Math.min(Math.max(sx, 84), width - 84);

  return (
    <div
      ref={box}
      role="img"
      aria-label={`Protected ${format(held)}, market ${format(marketNow)}. Drag across to read any moment.`}
      className="relative cursor-crosshair touch-pan-y select-none"
      style={{ height }}
      onPointerDown={onPointer}
      onPointerMove={onPointer}
      onPointerLeave={() => setScrub(null)}
      onPointerUp={(event) => event.pointerType !== "mouse" && setScrub(null)}
      onPointerCancel={() => setScrub(null)}
    >
      <svg width={width} height={height} aria-hidden="true" className="absolute inset-0 overflow-visible">
        <defs>
          <linearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#cdeedd" stopOpacity=".75" />
            <stop offset="1" stopColor="#cdeedd" stopOpacity="0" />
          </linearGradient>
        </defs>
        {GRID.map((t) => {
          const gy = height - py - t * (height - 2 * py);
          return <line key={t} x1={px} x2={xEnd} y1={gy} y2={gy} className="stroke-grid" strokeWidth={1} />;
        })}
        {latchAt !== null && (
          <line x1={xLatch} x2={xLatch} y1={(10 / 280) * height} y2={(262 / 280) * height} className="stroke-chart-guide" strokeDasharray="3 5" />
        )}
        <g key={rangeKey} className="animate-[fade-in_280ms_var(--ease-out-expo)_both] motion-reduce:animate-none">
          <path d={`M${xLatch.toFixed(1)} ${yHeld.toFixed(1)}L${xEnd.toFixed(1)} ${yHeld.toFixed(1)}L${xEnd.toFixed(1)} ${(height - py).toFixed(1)}L${xLatch.toFixed(1)} ${(height - py).toFixed(1)}Z`} fill={`url(#${fade})`} />
          <path d={line(market)} fill="none" className="stroke-chart-market" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
          <line x1={xLatch} x2={xEnd} y1={yHeld} y2={yHeld} className="stroke-forest" strokeWidth={3.2} strokeLinecap="round" />
        </g>
      </svg>

      {GRID.filter((t) => {
        const gy = height - py - t * (height - 2 * py);
        return yHeld < gy - 24 || yHeld > gy + 6;
      }).map((t) => (
        <span
          key={t}
          className="tabular pointer-events-none absolute right-2.5 mt-[-3px] -translate-y-full rounded-md bg-paper/90 px-[5px] py-px text-[11px] font-medium text-decor"
          style={{ top: height - py - t * (height - 2 * py) }}
        >
          {format(model.lo + (model.hi - model.lo) * t)}
        </span>
      ))}

      {latchAt !== null && latchCaption && (
        <span
          className={`tabular pointer-events-none absolute top-[-2px] text-[11.5px] font-medium whitespace-nowrap text-muted ${lateCaption ? "-translate-x-full" : ""}`}
          style={{ left: lateCaption ? xLatch - 8 : xLatch + 8 }}
        >
          {latchCaption}
        </span>
      )}

      <span
        className="tabular pointer-events-none absolute -translate-y-1/2 rounded-full bg-paper px-2.5 py-1 text-[12.5px] font-medium whitespace-nowrap text-ink-2 shadow-pill"
        style={{ right: 64, top: Math.min(Math.max(yMarket, 30), height - 30) + (marketBelow ? 24 : -24) }}
      >
        Market {format(marketNow)}
      </span>
      <span
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-forest px-[11px] py-[5px] font-display text-[13.5px] leading-[1.2] font-medium whitespace-nowrap text-white shadow-held"
        style={{ left: shortRun ? xEnd - 40 : (xLatch + xEnd) / 2, top: shortRun ? yHeld - 26 : yHeld }}
      >
        {heldPill}
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute size-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-forest shadow-[0_0_0_3px_var(--color-paper)]"
        style={{ left: xEnd, top: yHeld }}
      >
        <span className="absolute -inset-[7px] rounded-full bg-forest opacity-[.18] motion-safe:animate-[glow_2.4s_ease-in-out_infinite]" />
      </span>

      {scrubbed && (
        <>
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-ink" style={{ left: sx }} />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute size-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-paper shadow-[0_0_0_2px_var(--color-ink)]"
            style={{ left: sx, top: model.y(scrubbed.v) }}
          />
          {protectedThen !== null && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute size-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-paper shadow-[0_0_0_2.5px_var(--color-forest)]"
              style={{ left: sx, top: yHeld }}
            />
          )}
          <div
            role="status"
            className="tabular pointer-events-none absolute top-1 z-10 -translate-x-1/2 rounded-xl bg-ink px-2.5 py-[7px] text-[12px] leading-[1.35] whitespace-nowrap text-white shadow-[0_10px_24px_-10px_rgba(0,0,0,.5)]"
            style={{ left: tipLeft }}
          >
            <small className="block text-[11px] text-[#bdbcb4]">{formatTime(scrubbed.t)}</small>
            {protectedThen !== null && <b className="block font-semibold text-mint">Protected {format(protectedThen)}</b>}
            Market {format(scrubbed.v)}
          </div>
        </>
      )}
    </div>
  );
}
