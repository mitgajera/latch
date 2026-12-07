"use client";

import { useEffect, useRef, useState } from "react";
import { annualizedPercent } from "@/lib/latch/rate";
import { countWord } from "./landing-data";
import { prefersLessMotion, useSeen } from "./motion";
import { useMarket } from "./use-market";
import { useBacktest } from "./use-live";

const COUNT_MS = 1100;

// Counts up to `to` once it is on screen, then follows it.
function CountUp({ to, decimals, prefix = "", suffix = "", seen }: { to: number | null; decimals: number; prefix?: string; suffix?: string; seen: boolean }) {
  const [shown, setShown] = useState<number | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (to === null || !seen) return;
    if (started.current || prefersLessMotion()) {
      setShown(to);
      return;
    }
    started.current = true;
    const t0 = performance.now();
    let frame = 0;
    const step = (t: number) => {
      const p = Math.min((t - t0) / COUNT_MS, 1);
      setShown(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [to, seen]);
  if (to === null) return <>‒</>;
  return (
    <>
      {prefix}
      {(shown ?? 0).toFixed(decimals)}
      {suffix}
    </>
  );
}

export function Stats() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  const data = useBacktest();
  const { market } = useMarket();
  const rate = market ? Math.round(annualizedPercent(market.hourlyFundingRate) * 10) / 10 : null;
  const events = data?.totals.events ?? 0;
  const swings = data && events > 0 ? Number(data.totals.swingsAvoidedMicroUsd) / 1e6 : null;
  const fees = data && events > 0 ? Number(data.totals.feesMicroUsd) / 1e6 : null;

  return (
    <div className="stats reveal" ref={ref}>
      <div className="stat">
        <b className="tab">
          <CountUp to={swings} decimals={2} prefix="$" seen={seen} />
        </b>
        <small>
          of swings sat out per SOL, last {events > 0 ? `${events} moments` : "moments"}
          <sup>1</sup>
        </small>
      </div>
      <div className="stat">
        <b className="tab">
          <CountUp to={fees} decimals={2} prefix="$" seen={seen} />
        </b>
        <small>in fees for all {events > 0 ? countWord(events) : "of them"}</small>
      </div>
      <div className="stat">
        <b className="tab">
          <CountUp to={rate} decimals={1} suffix="%" seen={seen} />
        </b>
        <small>
          a year, {rate !== null && rate < 0 ? "paid while latched" : "earned while latched"}
          <sup>3</sup>
        </small>
      </div>
      <div className="stat">
        <b>0</b>
        <small>withdraws allowed to the automation key</small>
      </div>
    </div>
  );
}
