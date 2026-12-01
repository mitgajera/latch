"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FlatlineChart } from "@/components/flatline-chart";
import { api } from "@/lib/client/api";
import { useWide } from "@/lib/client/use-wide";
import { HIGH_LOOKBACK_DAYS, pickHeroExample, type Point } from "./hero-example";

// An example holding, clearly labelled as one. The prices under it are real.
const EXAMPLE_SOL = 10;
const REFRESH_MS = 60_000;

const dayFormat = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 });

// Axis labels, leaving out any tick that would sit on the held line and be struck through by it.
// Uses the same padded range FlatlineChart draws, where the ticks are a quarter of it apart.
function axisFor(market: number[], held: number): (value: number) => string {
  const values = market.concat(held);
  const hi = Math.max(...values);
  const span = Math.max(hi - Math.min(...values), hi * 0.04) * 1.36;
  return (value) => (Math.abs(value - held) < span * 0.07 ? "" : money.format(value));
}

// The two pills sit about 12% of the chart apart at minimum; closer than that they would overlap.
function pillsOverlap(market: number[], held: number): boolean {
  const values = market.concat(held);
  const hi = Math.max(...values);
  const span = Math.max(hi - Math.min(...values), hi * 0.04) * 1.36;
  return span > 0 ? (Math.abs(held - market[market.length - 1]) / span) * 0.8 < 0.14 : true;
}

function usePrices() {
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
          // Fewer than two prices cannot draw a line; show the retry state instead of loading forever.
          if (next.length > 1) {
            setPoints(next);
            setFailed(false);
          } else {
            setFailed(true);
          }
        })
        .catch(() => alive && setFailed(true));
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  // Prices that load but cannot make an example count as failed too, so the retry state shows.
  return { points, failed: (failed && points === null) || (points !== null && pickHeroExample(points) === null), retry };
}

// The page's one authored motion: on first load the lines draw in from the left, once.
function useDrawIn(ready: boolean) {
  const cover = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  useLayoutEffect(() => {
    const el = cover.current;
    if (!ready || done.current || !el) return;
    done.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // The resting class sets the CSS translate property, so animate that same property.
    const animation = el.animate([{ translate: "0 0" }, { translate: "100% 0" }], {
      duration: 1700,
      delay: 150,
      easing: "cubic-bezier(0.16, 1, 0.3, 1)",
      fill: "backwards",
    });
    // Where animation frames stall (a backgrounded tab, a capture tool), never leave the chart covered.
    const fallback = window.setTimeout(() => animation.cancel(), 2400);
    animation.finished.then(() => window.clearTimeout(fallback), () => {});
  }, [ready]);
  return cover;
}

export function HeroDemo() {
  const wide = useWide();
  const { points: prices, failed, retry } = usePrices();
  const example = prices ? pickHeroExample(prices) : null;
  const points = example?.points ?? null;
  const cover = useDrawIn(points !== null);

  const market = points?.map(([, p]) => p * EXAMPLE_SOL) ?? [];
  const latchIndex = example?.latchIndex ?? 0;
  const held = market[latchIndex] ?? 0;
  const now = market[market.length - 1] ?? 0;
  const latchedOn = points ? dayFormat.format(points[latchIndex][0]) : null;
  const since = market.slice(latchIndex);
  const low = since.length ? Math.min(...since) : 0;
  const high = since.length ? Math.max(...since) : 0;
  // On phones the pill would run off the right edge; the sentence above already gives both values.
  const showMarketPill = wide && market.length > 1 && !pillsOverlap(market, held);

  return (
    <figure className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <p className="font-display text-[19px] leading-tight font-medium tracking-[-0.02em] sm:text-[21px]">
            {latchedOn ? `${EXAMPLE_SOL} SOL, latched ${latchedOn}` : `${EXAMPLE_SOL} SOL, latched this week`}
          </p>
          <p className="tabular mt-1 text-[15px] text-muted">
            {points
              ? example?.kind === "high"
                ? `Not latched, it is worth ${money.format(now)} today. Latched, it held at ${money.format(held)}.`
                : `Not latched, it swung between ${money.format(low)} and ${money.format(high)}. Latched, it held at ${money.format(held)}.`
              : failed
                ? "Prices did not load."
                : "Loading SOL prices from Phoenix."}
          </p>
        </div>
        <ul className="flex items-center gap-4 text-[13px] font-medium text-ink-2" aria-label="Chart key">
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="h-[3px] w-5 rounded-full bg-forest" />
            Latched
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="h-[2px] w-5 rounded-full bg-[#8f8e86]" />
            Not latched
          </li>
        </ul>
      </div>

      <div className="relative h-[240px] overflow-hidden rounded-[24px] bg-card sm:h-[340px] lg:h-[400px]">
        {points ? (
          <div
            role="img"
            aria-label={`Example: ${EXAMPLE_SOL} SOL latched ${latchedOn} held at ${money.format(held)}. Not latched, it would be worth ${money.format(now)} now.`}
            className="h-full w-full"
          >
            <FlatlineChart
              market={market}
              heldValue={held}
              latchIndex={latchIndex}
              heldLabel={`Held at ${money.format(held)}`}
              marketLabel={showMarketPill ? `Not latched ${money.format(now)}` : undefined}
              latchCaption="Latched"
              height={wide ? 400 : 260}
              formatAxis={axisFor(market, held)}
            />
            <div
              ref={cover}
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 -left-16 right-0 translate-x-full bg-[linear-gradient(to_right,transparent,var(--color-card)_64px)]"
            />
          </div>
        ) : failed ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <p className="text-[15px] text-muted">Phoenix prices are not reachable right now.</p>
            <button
              type="button"
              onClick={retry}
              className="rounded-full bg-paper px-4 py-2 text-sm font-medium text-ink shadow-[0_0_0_1px_var(--color-line)] transition-colors hover:bg-canvas"
            >
              Try again
            </button>
          </div>
        ) : (
          <div aria-hidden="true" className="flex h-full flex-col justify-center gap-[22%] px-6 py-10">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-px w-full bg-line" />
            ))}
          </div>
        )}
      </div>

      <figcaption className="max-w-[640px] text-[13px] leading-relaxed text-muted">
        {example?.kind === "high"
          ? `Real SOL prices from Phoenix, every 4 hours. To show a fall, the example latches at the highest price of the last ${HIGH_LOOKBACK_DAYS} days; a latch on any day holds that day's value the same way. `
          : "Real SOL prices from Phoenix, every 4 hours over the last 7 days. "}
        The 10 SOL is an example amount, and the chart leaves out earnings and fees.
      </figcaption>
    </figure>
  );
}
