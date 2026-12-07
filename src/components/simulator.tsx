"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { Figure } from "./figure";
import { FlatlineChart } from "./flatline-chart";
import { useWide } from "@/lib/client/use-wide";

const FUTURE_STEPS = 24;

function money(value: number): string {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}
export function Simulator({
  pricesUsd,
  currentUsd,
  amountSol,
  lockedValueUsd,
}: {
  pricesUsd: number[];
  currentUsd: number;
  amountSol: number;
  lockedValueUsd: number;
}) {
  const current = currentUsd;
  const wide = useWide();
  const [target, setTarget] = useState(() => Math.round(current * 0.7));
  const min = Math.max(1, Math.round(current * 0.4));
  const max = Math.round(current * 2);
  const price = Math.min(Math.max(target, min), max);

  const market = useMemo(() => {
    const start = current * amountSol;
    const past = pricesUsd.slice(wide ? -72 : -FUTURE_STEPS).map((p) => p * amountSol).concat(start);
    const end = price * amountSol;
    const future = Array.from({ length: FUTURE_STEPS }, (_, i) => {
      const t = (i + 1) / FUTURE_STEPS;
      return start + (end - start) * t + Math.sin(i * 1.7) * start * 0.012 * (1 - t);
    });
    return past.concat(future);
  }, [pricesUsd, current, amountSol, price, wide]);

  const notLatched = price * amountSol;
  const change = current > 0 ? Math.round(((price - current) / current) * 100) : 0;

  return (
    <div className="lift relative min-w-0 overflow-hidden rounded-[24px] bg-paper pt-3.5 shadow-card">
      <div className="flex items-center justify-between gap-2.5 px-3.5 pb-1 text-[12px] text-muted">
        <span className="flex gap-3">
          <span className="inline-flex items-center gap-1.5">
            <i className="h-[3px] w-3 rounded-full bg-forest" />
            Latched
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="h-0.5 w-3 rounded-full bg-chart-market" />
            Not latched
          </span>
        </span>
        <span>Drag to read</span>
      </div>
      <div className="h-[220px] lg:h-[300px]">
        <FlatlineChart
          market={market}
          heldValue={lockedValueUsd}
          latchIndex={market.length - FUTURE_STEPS - 1}
          heldLabel={`Latched ${money(lockedValueUsd)}`}
          marketLabel={`Not latched ${money(notLatched)}`}
          heldPill={<Figure value={lockedValueUsd} format={money} animate="roll" />}
          marketPill={
            <>
              Not latched <Figure value={notLatched} format={money} animate="roll" />
            </>
          }
          latchCaption="Latch here"
          height={wide ? 300 : 220}
          formatValue={money}
          heldName="Latched"
          marketName="Not latched"
        />
      </div>
      <div className="flex flex-col gap-3 border-t border-line px-4 py-3.5 lg:flex-row lg:items-center lg:gap-[18px]">
        <div className="flex flex-1 items-center gap-3 lg:gap-[18px]">
          <label htmlFor="sim-target" className="text-[13px] whitespace-nowrap text-muted">
            If SOL goes to
          </label>
          <input
            id="sim-target"
            type="range"
            min={min}
            max={max}
            step={1}
            value={price}
            onChange={(event) => setTarget(Number(event.target.value))}
            className="latch-range min-w-0 flex-1"
            style={{ "--p": `${((price - min) / Math.max(max - min, 1)) * 100}%` } as CSSProperties}
            aria-valuetext={`$${price}`}
          />
        </div>
        <div className="tabular flex justify-between gap-[22px] text-[13px] text-muted" aria-live="polite">
          <span>
            SOL {change >= 0 ? "+" : ""}
            {change}%
            {/* The slider's own readout follows the thumb exactly; only the outcomes count. */}
            <b className="block font-display text-xl font-medium tracking-tight text-ink">${price}</b>
          </span>
          <span>
            Not latched
            <Figure value={notLatched} format={money} animate="roll" className="block font-display text-xl font-medium tracking-tight text-ink" />
          </span>
          <span>
            Latched
            <Figure value={lockedValueUsd} format={money} animate="roll" className="block font-display text-xl font-medium tracking-tight text-forest" />
          </span>
        </div>
      </div>
    </div>
  );
}
