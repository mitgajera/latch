"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { Figure } from "@/components/figure";
import { api } from "@/lib/client/api";
import { HIGH_LOOKBACK_DAYS, pickHeroExample, type Point } from "./hero-example";
import { motion } from "./motion";
import { STAGE_HEIGHT, STAGE_WIDTH, buildStage, readoutTops } from "./stage-geometry";
import { container } from "./styles";
import { solPrice, useMarket } from "./use-market";

// An example holding, clearly labelled as one. The prices under it are real.
const EXAMPLE_SOL = 10;
const HISTORY_REFRESH_MS = 5 * 60_000;
// History before the latch, as a share of the time since it.
const LEAD_IN_SHARE = 2 / 3;

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 });
const dollars = (value: number) => money.format(value);

function useHistory() {
  const [points, setPoints] = useState<Point[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .history("90d")
        .then((h) => {
          if (!alive) return;
          const next = h.points.map(([t, p]): Point => [t, Number(p) / 1e6]).filter(([, p]) => p > 0);
          if (next.length > 1 && pickHeroExample(next)) {
            setPoints(next);
            setFailed(false);
          } else {
            setFailed(true);
          }
        })
        .catch(() => alive && setFailed(true));
    load();
    const timer = setInterval(load, HISTORY_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [attempt]);
  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);
  return { points, failed: failed && points === null, retry };
}

function Readout({ label, value, held, className = "", style }: { label: string; value: number; held: boolean; className?: string; style?: CSSProperties }) {
  return (
    <div className={`flex flex-col gap-1 ${className}`} style={style}>
      <span className={`flex items-center gap-2 text-[13px] font-medium sm:text-[14px] ${held ? "text-mint" : "text-paper/60"}`}>
        <span aria-hidden="true" className={`size-2 flex-none rounded-full ${held ? "bg-mint" : "bg-paper/50 motion-safe:animate-live"}`} />
        {label}
      </span>
      <Figure
        value={value}
        format={dollars}
        animate="roll"
        className={`font-display text-[34px] leading-none font-medium tracking-[-0.035em] sm:text-[44px] lg:text-[52px] ${held ? "text-mint" : "text-paper/70"}`}
      />
    </div>
  );
}

// The example's prices with enough history before the latch that the latch lands about two fifths of
// the way across the stage, so the visitor sees the market move before it and after it.
function withLeadIn(points: Point[]): { points: Point[]; latchIndex: number; kind: "high" | "week" } | null {
  const example = pickHeroExample(points);
  if (!example) return null;
  const latchAt = example.points[example.latchIndex][0];
  const end = points[points.length - 1][0];
  const from = latchAt - (end - latchAt) * LEAD_IN_SHARE;
  const start = Math.max(0, points.findIndex(([t]) => t >= from));
  const latchIndex = points.findIndex(([t]) => t === latchAt);
  if (latchIndex < start) return example;
  return { points: points.slice(start), latchIndex: latchIndex - start, kind: example.kind };
}

export function HeroStage() {
  const { points, failed, retry } = useHistory();
  // The live price, so the unlatched figure moves while the visitor watches.
  const live = solPrice(useMarket().market);
  const example = points ? withLeadIn(points) : null;
  const market = example ? example.points.map(([, p]) => p * EXAMPLE_SOL) : [];
  const stage = example ? buildStage(market, example.latchIndex) : null;
  const held = example ? market[example.latchIndex] : 0;
  const now = live !== null ? live * EXAMPLE_SOL : (market[market.length - 1] ?? 0);
  const latchedOn = example ? dayFormat.format(example.points[example.latchIndex][0]) : null;
  const tops = stage ? readoutTops(stage.heldY, stage.endY) : null;
  const vars = stage ? ({ "--latch": stage.latchX } as CSSProperties) : undefined;

  const description = example
    ? `Example: ${EXAMPLE_SOL} SOL latched ${latchedOn} held at ${dollars(held)}. Not latched, it is worth ${dollars(now)} now.`
    : undefined;

  return (
    // The line comes in from the left edge of the screen; the readouts line up with the page's right edge.
    <figure className="flex min-h-0 flex-1 flex-col">
      <div className="relative flex min-h-[200px] flex-1 pr-5 sm:pr-8 lg:min-h-[260px] lg:pr-[max(3rem,calc((100vw-1240px)/2+3rem))]">
        {/* Hairlines give the lines something to move against. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col justify-between py-[8%]">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-px w-full bg-paper/[0.06]" />
          ))}
        </div>

        <div className="relative flex-1 lg:mr-[clamp(220px,22vw,320px)]" role={stage ? "img" : undefined} aria-label={description} style={vars}>
          {stage && (
            <>
              <svg viewBox={`0 0 ${STAGE_WIDTH} ${STAGE_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true" className={`absolute inset-0 h-full w-full overflow-visible ${motion.before}`}>
                <path d={stage.before} fill="none" stroke="rgba(255,255,255,0.42)" strokeWidth={1.6} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </svg>
              <svg viewBox={`0 0 ${STAGE_WIDTH} ${STAGE_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true" className={`absolute inset-0 h-full w-full overflow-visible ${motion.after}`}>
                <path d={stage.after} fill="none" stroke="rgba(255,255,255,0.42)" strokeWidth={1.6} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                <path d={stage.held} fill="none" stroke="var(--color-mint)" strokeWidth={3} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </svg>
              {/* The latch point, drawn in HTML so it stays round however the stage stretches. */}
              <span
                aria-hidden="true"
                className="absolute"
                style={{ left: `${stage.latchX * 100}%`, top: `${stage.heldY * 100}%` }}
              >
                <span className={`absolute -top-[18px] -left-[18px] size-9 rounded-full border border-mint/70 opacity-0 ${motion.latchRing}`} />
                <span className={`absolute -top-[7px] -left-[7px] size-3.5 rounded-full bg-mint ring-4 ring-[#0a2620] ${motion.latchDot}`} />
                <span className={`absolute bottom-4 left-1/2 -translate-x-1/2 text-[12px] font-medium whitespace-nowrap text-mint/90 sm:text-[13px] ${motion.latchDot}`}>
                  Latched {latchedOn}
                </span>
              </span>
              <span aria-hidden="true" className={`absolute right-0 size-2.5 translate-x-1/2 -translate-y-1/2 rounded-full bg-paper/60 ${motion.arrive}`} style={{ top: `${stage.endY * 100}%` }} />
              <span aria-hidden="true" className={`absolute right-0 size-3 translate-x-1/2 -translate-y-1/2 rounded-full bg-mint ${motion.arrive}`} style={{ top: `${stage.heldY * 100}%` }} />
            </>
          )}
          {failed && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="text-[15px] text-forest-soft">Phoenix prices are not reachable right now.</p>
              <button
                type="button"
                onClick={retry}
                className="rounded-full px-4 py-2 text-sm font-medium text-paper shadow-[0_0_0_1px_rgba(255,255,255,0.25)] transition-colors hover:bg-paper/10"
              >
                Try again
              </button>
            </div>
          )}
          {!stage && !failed && <span className="sr-only">Loading SOL prices from Phoenix.</span>}
        </div>

        {/* Readouts beside the line ends on wide screens. */}
        {stage && tops && (
          <div aria-hidden="true" className="absolute inset-y-0 right-[max(3rem,calc((100vw-1240px)/2+3rem))] hidden w-[clamp(220px,22vw,320px)] pl-8 lg:block">
            <Readout label="Latched" value={held} held className={`absolute -translate-y-1/2 ${motion.arrive}`} style={{ top: `${tops.held}%` }} />
            <Readout label="Not latched" value={now} held={false} className={`absolute -translate-y-1/2 ${motion.arriveLate}`} style={{ top: `${tops.market}%` }} />
          </div>
        )}
      </div>

      {/* On phones the readouts sit below the stage. */}
      <div aria-hidden="true" className={`${container} mt-6 grid min-h-[68px] grid-cols-2 gap-4 lg:hidden`}>
        {stage && (
          <>
            <Readout label="Latched" value={held} held className={motion.arrive} />
            <Readout label="Not latched" value={now} held={false} className={motion.arriveLate} />
          </>
        )}
      </div>

      <figcaption className={`${container} mt-5 text-[13px] leading-relaxed text-forest-soft/80`}>
        {EXAMPLE_SOL} SOL as an example, on real Phoenix prices
        {example?.kind === "high" ? `, latched at the high of the last ${HIGH_LOOKBACK_DAYS} days` : " over the last week"}. Leaves out earnings and fees.
      </figcaption>
    </figure>
  );
}
