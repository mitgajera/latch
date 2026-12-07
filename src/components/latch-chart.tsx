"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from "react";

// Home's latched chart: the protected value as a flat line from the moment of the latch, the market
// value of the same SOL as a smoothed line, and only the gap between them filled. Time runs left to
// right; the axis sits outside the plot on the right.

export interface LatchChartProps {
  // [time in ms, SOL price in dollars], oldest first, the live price last.
  points: [number, number][];
  sol: number;
  held: number;
  // The SOL price the latch locked, so the market line starts exactly where the protected one does.
  entryPrice: number;
  since: number | null;
  height: number;
  rangeKey: string;
  heldPill: ReactNode;
  format: (value: number) => string;
  formatTime: (ms: number) => string;
  latchCaption: string | null;
}

const AXIS_W = 66;
const TOP = 22;
const BOTTOM = 10;
// Room kept above and below the lines, as a share of their spread.
const Y_PAD = 0.13;
// About one drawn point per this many pixels; the samples themselves are untouched.
const PX_PER_POINT = 3;

type P = { x: number; y: number };

// Fritsch-Carlson monotone cubic through the points, so the curve never overshoots a sample.
function monotonePath(pts: P[]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M${pts[0].x},${pts[0].y}`;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1].x - pts[i].x);
    slope.push(dx[i] === 0 ? 0 : (pts[i + 1].y - pts[i].y) / dx[i]);
  }
  const tangent = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    tangent.push(slope[i - 1] * slope[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / slope[i - 1] + (dx[i] + 2 * dx[i - 1]) / slope[i]));
  }
  tangent.push(slope[n - 2]);
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${(pts[i].x + h).toFixed(1)},${(pts[i].y + h * tangent[i]).toFixed(1)} ${(pts[i + 1].x - h).toFixed(1)},${(pts[i + 1].y - h * tangent[i + 1]).toFixed(1)} ${pts[i + 1].x.toFixed(1)},${pts[i + 1].y.toFixed(1)}`;
  }
  return d;
}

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

// Near the latch point the market line leaves the locked price for the next samples. When those sit
// far off, the drawing skips the closest ones (up to EASE_PX) so the line eases over instead of dropping.
const EASE_PX = 48;
const EASE_SLOPE = 1.2;

function easeFrom(pts: P[]): P[] {
  if (pts.length < 3) return pts;
  const a = pts[0];
  let i = 1;
  while (i < pts.length - 1 && pts[i].x - a.x < EASE_PX && Math.abs(pts[i].y - a.y) > EASE_SLOPE * (pts[i].x - a.x)) i++;
  return [a, ...pts.slice(i)];
}

function easeInto(pts: P[]): P[] {
  return easeFrom(pts.map((p) => ({ x: -p.x, y: p.y })).reverse())
    .reverse()
    .map((p) => ({ x: -p.x, y: p.y }));
}

// Three round values inside [lo, hi] for the gridlines.
function ticks(lo: number, hi: number): number[] {
  const raw = (hi - lo) / 3;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const first = Math.ceil(lo / step) * step;
  const out: number[] = [];
  for (let v = first; v <= hi && out.length < 3; v += step) out.push(v);
  return out;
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

  const model = useMemo(() => {
    if (width === 0 || points.length < 2) return null;
    const t0 = points[0][0];
    const t1 = points[points.length - 1][0];
    const latchAt = since !== null && since > t0 && since < t1 ? since : null;
    // The market line runs through the locked price at the moment of the latch, so the two lines
    // meet there instead of the market stepping down from it.
    const series = points.map(([t, p]) => ({ t, v: p * sol }));
    if (latchAt !== null) {
      const at = series.findIndex((s) => s.t >= latchAt);
      series.splice(at, 0, { t: latchAt, v: entryPrice * sol });
    }
    const values = series.map((s) => s.v).concat(held);
    const rawLo = Math.min(...values);
    const rawHi = Math.max(...values);
    const spread = Math.max(rawHi - rawLo, rawHi * 0.01);
    const lo = rawLo - spread * Y_PAD;
    const hi = rawHi + spread * Y_PAD;
    const plotW = width - AXIS_W;
    const x = (t: number) => ((t - t0) / (t1 - t0 || 1)) * plotW;
    const y = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * (height - TOP - BOTTOM);
    const pts = series.map((s) => ({ x: x(s.t), y: y(s.v) }));
    const split = latchAt === null ? 0 : series.findIndex((s) => s.t === latchAt);
    const before = split > 0 ? easeInto(thin(pts.slice(0, split + 1))) : [];
    const after = latchAt === null ? thin(pts) : easeFrom(thin(pts.slice(split)));
    const xLatch = latchAt === null ? 0 : x(latchAt);
    const yHeld = y(held);
    return { series, lo, hi, plotW, x, y, before, after, xLatch, yHeld, latchAt, end: pts[pts.length - 1] };
  }, [width, points, sol, held, entryPrice, since, height]);

  if (!model) return <div ref={box} style={{ height }} />;

  const { plotW, before, after, xLatch, yHeld, latchAt, end } = model;
  const afterPath = monotonePath(after);
  const gap = `${afterPath}L${end.x.toFixed(1)},${yHeld.toFixed(1)}L${xLatch.toFixed(1)},${yHeld.toFixed(1)}Z`;
  const marketNow = model.series[model.series.length - 1].v;
  // Both end values sit in the axis gutter beside their lines, nudged apart when the lines are close;
  // an axis label they would cover is left out.
  const heldAbove = yHeld <= end.y;
  const tooClose = Math.abs(end.y - yHeld) < 24;
  const mid = (yHeld + end.y) / 2;
  const heldTagY = tooClose ? mid + (heldAbove ? -12 : 12) : yHeld;
  const marketTagY = tooClose ? mid + (heldAbove ? 12 : -12) : end.y;
  const clear = (ty: number) => Math.abs(ty - heldTagY) > 14 && Math.abs(ty - marketTagY) > 12;

  const scrubbed = scrub === null ? null : model.series[scrub];
  const onPointer = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = Math.min(Math.max(event.clientX - rect.left, 0), plotW);
    let best = 0;
    for (let i = 1; i < model.series.length; i++) {
      if (Math.abs(model.x(model.series[i].t) - px) < Math.abs(model.x(model.series[best].t) - px)) best = i;
    }
    setScrub(best);
  };

  const sx = scrubbed ? model.x(scrubbed.t) : 0;
  const protectedThen = scrubbed && (latchAt === null || scrubbed.t >= latchAt) ? held : null;

  return (
    <div ref={box} role="img" aria-label={`Protected ${format(held)}, market ${format(marketNow)}. Drag across to read any moment.`} className="relative select-none" style={{ height }}>
      <svg width={width} height={height} aria-hidden="true" className="absolute inset-0 overflow-visible">
        <defs>
          <clipPath id={`below-${rangeKey}`}>
            <rect x={0} y={yHeld} width={plotW} height={Math.max(0, height - yHeld)} />
          </clipPath>
          <clipPath id={`above-${rangeKey}`}>
            <rect x={0} y={0} width={plotW} height={Math.max(0, yHeld)} />
          </clipPath>
        </defs>
        {ticks(model.lo, model.hi).map((v) => (
          <g key={v}>
            <line x1={0} x2={plotW} y1={model.y(v)} y2={model.y(v)} className="stroke-line" strokeWidth={1} />
            {clear(model.y(v)) && (
              <text x={plotW + 10} y={model.y(v)} dy="0.32em" className="tabular fill-muted text-[11px]">
                {format(v)}
              </text>
            )}
          </g>
        ))}
        <g key={rangeKey} className="animate-[fade-in_280ms_var(--ease-out-expo)_both] motion-reduce:animate-none">
          <path d={gap} clipPath={`url(#below-${rangeKey})`} className="fill-mint" opacity={0.75} />
          <path d={gap} clipPath={`url(#above-${rangeKey})`} className="fill-amber" opacity={0.6} />
          {before.length > 1 && <path d={monotonePath(before)} fill="none" className="stroke-chart-market" strokeWidth={1.5} opacity={0.45} strokeLinecap="round" />}
          <path d={afterPath} fill="none" className="stroke-chart-market" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          <line x1={xLatch} x2={plotW} y1={yHeld} y2={yHeld} className="stroke-forest" strokeWidth={3} strokeLinecap="round" />
          {latchAt !== null && (
            <>
              <line x1={xLatch} x2={xLatch} y1={TOP - 4} y2={height - BOTTOM} className="stroke-forest" strokeWidth={1} strokeDasharray="3 4" opacity={0.6} />
              <circle cx={xLatch} cy={yHeld} r={3.5} className="fill-forest" />
            </>
          )}
          <circle cx={end.x} cy={end.y} r={8} className="fill-chart-market opacity-20 motion-safe:animate-live" />
          <circle cx={end.x} cy={end.y} r={3.5} className="fill-chart-market" />
        </g>
        {scrubbed && (
          <g>
            <line x1={sx} x2={sx} y1={TOP - 4} y2={height - BOTTOM} className="stroke-ink" strokeWidth={1} opacity={0.35} />
            <circle cx={sx} cy={model.y(scrubbed.v)} r={4} className="fill-paper stroke-chart-market" strokeWidth={2} />
            {protectedThen !== null && <circle cx={sx} cy={yHeld} r={4} className="fill-paper stroke-forest" strokeWidth={2} />}
          </g>
        )}
      </svg>

      {latchAt !== null && latchCaption && (
        <span
          className="tabular absolute top-0 -translate-x-1/2 rounded-full bg-paper px-1.5 text-[11px] font-medium whitespace-nowrap text-forest"
          style={{ left: Math.min(Math.max(xLatch, 50), plotW - 50) }}
        >
          {latchCaption}
        </span>
      )}

      <span
        className="tabular absolute -translate-y-1/2 rounded-full bg-forest px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap text-mint shadow-held"
        style={{ top: heldTagY, left: plotW + 6 }}
      >
        {heldPill}
      </span>
      <span
        className="tabular absolute -translate-y-1/2 rounded-full bg-card px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap text-ink-2 shadow-[0_0_0_1px_var(--color-line)]"
        style={{ top: marketTagY, left: plotW + 6 }}
      >
        {format(marketNow)}
      </span>

      {scrubbed && (
        <div
          role="status"
          className="tabular pointer-events-none absolute top-1 z-10 w-[176px] rounded-[14px] bg-paper px-3 py-2.5 text-[12px] shadow-[0_8px_24px_rgba(11,11,10,.14),0_0_0_1px_rgba(11,11,10,.06)]"
          style={{ left: Math.min(Math.max(sx - 88, 0), plotW - 176) }}
        >
          <p className="font-semibold">{formatTime(scrubbed.t)}</p>
          <dl className="mt-1.5 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5">
            <dt className="text-muted">Protected</dt>
            <dd className="text-right font-semibold text-forest">{protectedThen === null ? "not latched" : format(protectedThen)}</dd>
            <dt className="text-muted">Market</dt>
            <dd className="text-right font-semibold">{format(scrubbed.v)}</dd>
            {protectedThen !== null && (
              <>
                <dt className="text-muted">{protectedThen >= scrubbed.v ? "Kept" : "Given up"}</dt>
                <dd className={`text-right font-semibold ${protectedThen >= scrubbed.v ? "text-forest" : "text-amber-ink"}`}>{format(Math.abs(protectedThen - scrubbed.v))}</dd>
              </>
            )}
          </dl>
        </div>
      )}

      <div
        className="absolute inset-y-0 left-0 cursor-crosshair touch-pan-y"
        style={{ width: plotW }}
        onPointerDown={onPointer}
        onPointerMove={onPointer}
        onPointerLeave={() => setScrub(null)}
        onPointerUp={(event) => event.pointerType !== "mouse" && setScrub(null)}
        onPointerCancel={() => setScrub(null)}
      />
    </div>
  );
}
