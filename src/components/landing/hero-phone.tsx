"use client";

import { useCallback, useId, useState } from "react";
import { Ico, LogoMark, Roll, SolMark, type IconName } from "./icons";
import { useEvery } from "./motion";
import { solPrice, useMarket } from "./use-market";

export type Scene = "watch" | "latch" | "hold" | "free";
export const SCENES: readonly Scene[] = ["watch", "latch", "hold", "free"];
const SCENE_MS = 4200;

// One example around a Fed decision, told in four beats: 10 SOL, priced at today's SOL price so the
// example never shows a stale one. Illustrative numbers, not a record.
export const EXAMPLE_PRICE = 116.54;
const EXAMPLE_SOL = 10;

type Copy = { t1: string; t2: string; st: string; since: string; big: string; cap: string; btn: string; held: string; earn: string; saved: string };

const usdCents = (value: number) => `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const usdWhole = (value: number) => `$${Math.round(value).toLocaleString("en-US")}`;

// The example's dollar figures at `price`: before the move SOL sits 1.6% above the latch price, and it
// ends 7.1% below it, so the 10 SOL latched keep that 7.1% as "saved".
export function exampleFigures(price: number) {
  const latched = EXAMPLE_SOL * price;
  return { latched, before: latched * 1.0161, after: latched * 0.9289, saved: latched * 0.0711 };
}

function copyAt(price: number): Record<Scene, Copy> {
  const f = exampleFigures(price);
  return {
    watch: { t1: "Fed decision in 2 hours.", t2: "Your SOL is free.", st: "Not latched", since: "plain SOL", big: usdCents(f.before), cap: "Moves with the SOL price", btn: `Latch ${usdWhole(f.before)}`, held: "$0", earn: "0%", saved: "$0" },
    latch: { t1: "Fed decision in 30 min.", t2: "Latched for it.", st: "Latched", since: "just now", big: usdCents(f.latched), cap: "Locked in dollars, in your own Phoenix account", btn: "Unlatch", held: usdWhole(f.latched), earn: "9.8%", saved: "$0" },
    hold: { t1: "Fed decision today.", t2: "You are latched.", st: "Latched", since: "since 13:30", big: usdCents(f.latched), cap: "Locked in dollars, in your own Phoenix account", btn: "Unlatch", held: usdWhole(f.latched), earn: "9.8%", saved: usdWhole(f.saved) },
    free: { t1: "Decision is out.", t2: "Let go 2 hours after.", st: "Not latched", since: "unlatched 16:00", big: usdCents(f.after), cap: "10.76 SOL, more than you started with", btn: "Latch", held: "$0", earn: "0%", saved: usdWhole(f.saved) },
  };
}

export function exampleLatchedText(price: number): string {
  return usdCents(exampleFigures(price).latched);
}

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const N = 80;
const W = 300;
const H = 170;
const LATCH = 30;
const EVENT = 40;
const CHART = (() => {
  const random = seeded(41);
  const raw: number[] = [];
  let v = 1;
  for (let i = 0; i < N; i++) {
    let step = (random() - 0.5) * 0.009;
    if (i > EVENT && i < 66) step -= 0.0046;
    v *= 1 + step;
    raw.push(v);
  }
  const scale = EXAMPLE_PRICE / raw[LATCH];
  const values = raw.map((y) => y * scale);
  const lo = Math.min(...values) - 2;
  const hi = Math.max(...values) + 3;
  const x = (i: number) => 6 + (i / (N - 1)) * (W - 12);
  const y = (value: number) => 26 + (1 - (value - lo) / (hi - lo)) * (H - 46);
  const line = (a: number, b: number) =>
    values
      .slice(a, b + 1)
      .map((value, j) => `${j ? "L" : "M"}${x(a + j).toFixed(1)} ${y(value).toFixed(1)}`)
      .join(" ");
  const heldY = Number(y(values[LATCH]).toFixed(1));
  return {
    before: line(0, LATCH),
    after: line(LATCH, N - 1),
    latchX: x(LATCH),
    eventX: x(EVENT),
    endX: x(N - 1),
    heldY,
    endY: y(values[N - 1]),
    // Where the chart ends, as a share of the latch price.
    endRatio: values[N - 1] / EXAMPLE_PRICE,
  };
})();

const pct = (value: number, total: number) => `${(value / total) * 100}%`;

const TABS: [IconName, string][] = [
  ["home", "Home"],
  ["shield", "Protect"],
  ["earn", "Earn"],
  ["list", "Activity"],
  ["user", "Profile"],
];

// The hero plays the four beats on a loop, starting mid-story.
export function useLoopingScene(): Scene {
  const [index, setIndex] = useState(2);
  const next = useCallback(() => setIndex((i) => (i + 1) % SCENES.length), []);
  useEvery(SCENE_MS, next);
  return SCENES[index];
}

// The Latch app on a phone, showing one beat of a latch around a Fed decision.
export function HeroPhone({ scene, still = false }: { scene: Scene; still?: boolean }) {
  const { market } = useMarket();
  const price = Math.round((solPrice(market) ?? EXAMPLE_PRICE) * 100) / 100;
  const s = copyAt(price)[scene];
  const fade = `lnd-fade-${useId()}`;
  const [whole, cents] = s.big.split(".");
  return (
    <div className={`phone${still ? " still" : ""}`} data-s={scene} role="img" aria-label="Example: the Latch app on a phone, locking the dollar value of SOL through a Fed decision">
      <span className="hw act" />
      <span className="hw v1" />
      <span className="hw v2" />
      <span className="hw pw" />
      <div className="scr" aria-hidden="true">
        <div className="s-bar">
          <span>9:41</span>
          <span className="s-ind">
            <svg width="17" height="11" viewBox="0 0 17 11">
              <rect x="0" y="7" width="3" height="4" rx="1" />
              <rect x="4.5" y="5" width="3" height="6" rx="1" />
              <rect x="9" y="2.5" width="3" height="8.5" rx="1" />
              <rect x="13.5" y="0" width="3" height="11" rx="1" />
            </svg>
            <svg width="15" height="11" viewBox="0 0 15 11">
              <path d="M7.5 2.2c2.2 0 4.2.9 5.7 2.3l1.1-1.1A9.6 9.6 0 0 0 7.5.6 9.6 9.6 0 0 0 .7 3.4l1.1 1.1a8 8 0 0 1 5.7-2.3Z" />
              <path d="M7.5 5.4c1.3 0 2.5.5 3.4 1.3L12 5.6a6.4 6.4 0 0 0-9 0l1.1 1.1c.9-.8 2.1-1.3 3.4-1.3Z" />
              <path d="M7.5 8.4c.5 0 1 .2 1.3.5L7.5 10.3 6.2 8.9c.3-.3.8-.5 1.3-.5Z" />
            </svg>
            <svg width="25" height="12" viewBox="0 0 25 12">
              <rect x=".5" y=".5" width="21" height="11" rx="3.5" fill="none" stroke="currentColor" opacity=".4" />
              <rect x="2" y="2" width="16" height="8" rx="2" />
              <path d="M23 4v4c.8-.3 1.3-1.1 1.3-2S23.8 4.3 23 4Z" opacity=".45" />
            </svg>
          </span>
        </div>
        <div className="s-top">
          <span className="brand">
            <LogoMark />
            latch
          </span>
          <span className="s-chip">
            <SolMark />
            {usdCents(price)}
          </span>
        </div>
        <div className="s-title">
          <span className="m">{s.t1}</span>
          <span>{s.t2}</span>
        </div>
        <div className="s-card">
          <span className="fill" />
          <div className="s-top2">
            <span>{s.st}</span>
            <small>{s.since}</small>
          </div>
          <div className="s-big">
            <span>
              <Roll text={whole} />
            </span>
            <span className="c">
              <Roll text={`.${cents}`} />
            </span>
          </div>
          <div className="s-cap">{s.cap}</div>
          <div className="s-btn">{s.btn}</div>
        </div>
        <div className="s-chart">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
            <defs>
              <linearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#cdeedd" stopOpacity=".85" />
                <stop offset="1" stopColor="#cdeedd" stopOpacity="0" />
              </linearGradient>
            </defs>
            <g className="gr">
              <line x1="0" x2={W} y1="60" y2="60" />
              <line x1="0" x2={W} y1="110" y2="110" />
            </g>
            <line className="evl" x1={CHART.eventX} x2={CHART.eventX} y1="22" y2={H} />
            <line className="lat" x1={CHART.latchX} x2={CHART.latchX} y1="22" y2={H} />
            <path className="mkt" d={CHART.before} style={{ stroke: "#3a3934" }} />
            <g className="p-after">
              <g className="g-held">
                <path fill={`url(#${fade})`} d={`M${CHART.latchX} ${CHART.heldY} L${CHART.endX} ${CHART.heldY} L${CHART.endX} ${H} L${CHART.latchX} ${H} Z`} />
              </g>
              <path className="mkt" d={CHART.after} />
              <g className="g-held">
                <path className="held" d={`M${CHART.latchX} ${CHART.heldY} L${CHART.endX} ${CHART.heldY}`} />
              </g>
            </g>
          </svg>
          <span className="s-ev" style={{ left: pct(CHART.eventX, W) }}>
            Fed
          </span>
          <span className="s-click" style={{ left: pct(CHART.latchX, W), top: pct(CHART.heldY, H) }} />
          <span className="s-pill h" style={{ top: `calc(${pct(CHART.heldY, H)} - 14px)` }}>
            {usdWhole(EXAMPLE_SOL * price)}
          </span>
          <span className="s-pill m" style={{ top: pct(CHART.endY, H) }}>
            SOL {usdWhole(EXAMPLE_SOL * price * CHART.endRatio)}
          </span>
        </div>
        <div className="s-stats">
          <div>
            <small>Value held</small>
            <b>{s.held}</b>
          </div>
          <div>
            <small>Earning</small>
            <b>{s.earn}</b>
          </div>
          <div>
            <small>Saved</small>
            <b>{s.saved}</b>
          </div>
        </div>
        <div className="s-tabs">
          {TABS.map(([icon, label]) => (
            <i key={label}>
              <b>
                <Ico name={icon} />
              </b>
              {label}
            </i>
          ))}
        </div>
        <span className="s-home" />
      </div>
    </div>
  );
}
