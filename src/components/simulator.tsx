"use client";

import { useMemo, useState } from "react";
import { FlatlineChart } from "./flatline-chart";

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
  const [target, setTarget] = useState(() => Math.round(current * 0.7));
  const min = Math.max(1, Math.round(current * 0.4));
  const max = Math.round(current * 2);
  const price = Math.min(Math.max(target, min), max);

  const market = useMemo(() => {
    const start = current * amountSol;
    const past = pricesUsd.slice(-72).map((p) => p * amountSol).concat(start);
    const end = price * amountSol;
    const future = Array.from({ length: FUTURE_STEPS }, (_, i) => {
      const t = (i + 1) / FUTURE_STEPS;
      return start + (end - start) * t + Math.sin(i * 1.7) * start * 0.012 * (1 - t);
    });
    return past.concat(future);
  }, [pricesUsd, current, amountSol, price]);

  const notLatched = price * amountSol;
  const change = current > 0 ? Math.round(((price - current) / current) * 100) : 0;

  return (
    <div className="relative h-[352px]">
      <FlatlineChart
        market={market}
        heldValue={lockedValueUsd}
        latchIndex={market.length - FUTURE_STEPS - 1}
        heldLabel={`Latched ${money(lockedValueUsd)}`}
        marketLabel={`Not latched ${money(notLatched)}`}
        latchCaption="Latch here"
        height={352}
        bottomInset={66}
      />
      <div className="absolute right-6 bottom-5 left-6 flex items-center gap-[18px] rounded-2xl bg-paper px-4 py-3 shadow-[0_0_0_1px_var(--color-line),0_10px_24px_-16px_rgba(0,0,0,.25)]">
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
          className="flex-1"
          aria-valuetext={`$${price}`}
        />
        <div className="tabular flex gap-[22px] text-[13px] text-muted" aria-live="polite">
          <span>
            SOL {change >= 0 ? "+" : ""}
            {change}%<b className="block font-display text-xl font-medium tracking-tight text-ink">${price}</b>
          </span>
          <span>
            Not latched<b className="block font-display text-xl font-medium tracking-tight text-ink">{money(notLatched)}</b>
          </span>
          <span>
            Latched<b className="block font-display text-xl font-medium tracking-tight text-forest">{money(lockedValueUsd)}</b>
          </span>
        </div>
      </div>
    </div>
  );
}
