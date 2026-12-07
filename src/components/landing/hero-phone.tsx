"use client";

import { useEffect, useState } from "react";
import { LogoMark } from "@/components/logo";
import { TAB_ICONS } from "@/components/bottom-nav";
import { Figure } from "@/components/figure";
import { TokenLogo } from "@/components/kit";

type Scene = "watch" | "latch" | "hold" | "free";
const ORDER: readonly Scene[] = ["watch", "latch", "hold", "free"];
const SCENE_MS = 4200;

// One example around a Fed decision, told in four beats. Illustrative numbers, not a record.
const SCENES: Record<Scene, { t1: string; t2: string; status: string; since: string; value: number; caption: string; button: string; held: string; earn: string; saved: string }> = {
  watch: { t1: "Fed decision in 2 hours.", t2: "Your SOL is free.", status: "Not latched", since: "plain SOL", value: 1184.2, caption: "Moves with the SOL price", button: "Latch $1,184", held: "$0", earn: "0%", saved: "$0" },
  latch: { t1: "Fed decision in 2 hours.", t2: "Latched for it.", status: "Latched", since: "just now", value: 1165.4, caption: "Held in dollars, in your own Phoenix account", button: "Unlatch", held: "$1,165", earn: "9.8%", saved: "$0" },
  hold: { t1: "Fed decision today.", t2: "You are latched.", status: "Latched", since: "since 12:00", value: 1165.4, caption: "Held in dollars, in your own Phoenix account", button: "Unlatch", held: "$1,165", earn: "9.8%", saved: "$83" },
  free: { t1: "Decision is out.", t2: "Let go after an hour.", status: "Not latched", since: "unlatched 15:00", value: 1082.6, caption: "10.76 SOL, more than you started with", button: "Latch", held: "$0", earn: "0%", saved: "$83" },
};

const cents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

// A fixed, seeded path so the drawing is the same on the server and in the browser.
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
  const scale = 116.54 / raw[LATCH];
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
  const heldY = y(values[LATCH]);
  return {
    before: line(0, LATCH),
    after: line(LATCH, N - 1),
    latchX: x(LATCH),
    eventX: x(EVENT),
    endX: x(N - 1),
    heldY,
    endY: y(values[N - 1]),
    endPrice: Math.round(values[N - 1] * 10),
  };
})();

const pct = (value: number, total: number) => `${(value / total) * 100}%`;

const TABS = ["Home", "Protect", "Earn", "Activity", "Profile"];

function useScene(): Scene {
  const [index, setIndex] = useState(2);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => {
      if (!document.hidden) setIndex((i) => (i + 1) % ORDER.length);
    }, SCENE_MS);
    return () => clearInterval(timer);
  }, []);
  return ORDER[index];
}

// The Latch app on a phone, playing through one latch around a Fed decision.
export function HeroPhone() {
  const scene = useScene();
  const s = SCENES[scene];
  const held = scene === "latch" || scene === "hold";
  const showsHeld = scene !== "watch";
  return (
    <div className="lnd-phone" data-s={scene} data-held={held || undefined} role="img" aria-label="The Latch app on a phone, holding SOL at its dollar value through a Fed decision">
      <span className="lnd-hw top-[108px] -left-0.5 h-[22px]" />
      <span className="lnd-hw top-[150px] -left-0.5 h-11" />
      <span className="lnd-hw top-[204px] -left-0.5 h-11" />
      <span className="lnd-hw top-[166px] -right-0.5 h-[70px]" />
      <div aria-hidden="true" className="lnd-screen relative isolate grid h-full content-start gap-[9px] overflow-hidden rounded-[41px] bg-canvas px-[13px] pt-[50px] pb-[13px] text-[11px] text-ink">
        <div className="absolute inset-x-0 top-2.5 flex h-[25px] items-center justify-between pr-[22px] pl-[30px] text-[13px] leading-none font-semibold tracking-[-0.01em]">
          <span>9:41</span>
          <span className="inline-flex items-center gap-[5px]">
            <svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor">
              <rect x="0" y="7" width="3" height="4" rx="1" />
              <rect x="4.5" y="5" width="3" height="6" rx="1" />
              <rect x="9" y="2.5" width="3" height="8.5" rx="1" />
              <rect x="13.5" y="0" width="3" height="11" rx="1" />
            </svg>
            <svg width="25" height="12" viewBox="0 0 25 12" fill="currentColor">
              <rect x=".5" y=".5" width="21" height="11" rx="3.5" fill="none" stroke="currentColor" opacity=".4" />
              <rect x="2" y="2" width="16" height="8" rx="2" />
            </svg>
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-display text-[15px] font-semibold tracking-[-0.035em]">
            <LogoMark className="size-[17px]" />
            latch
          </span>
          <span className="inline-flex h-6 items-center gap-1 rounded-full bg-paper pr-[7px] pl-[3px] text-[10.5px] font-semibold shadow-pill">
            <TokenLogo name="sol" size={17} />
            $116.54
          </span>
        </div>

        <p className="font-display text-[19px] leading-[1.08] font-medium tracking-[-0.03em]">
          <span className="block text-muted">{s.t1}</span>
          {s.t2}
        </p>

        <div className={`relative isolate grid gap-1.5 overflow-hidden rounded-[18px] bg-paper p-3 shadow-hairline transition-colors duration-500 ${held ? "text-mint" : ""}`}>
          <span className="lnd-fill forest-card absolute inset-0 -z-10" />
          <div className="flex justify-between text-[10.5px] font-semibold">
            <span>{s.status}</span>
            <small className="font-medium opacity-70">{s.since}</small>
          </div>
          <Figure value={s.value} format={(v) => cents.format(v)} animate="roll" className={`font-display text-[30px] leading-none font-medium tracking-[-0.035em] ${held ? "text-white" : ""}`} />
          <div className="text-[10px] opacity-75">{s.caption}</div>
          <div className={`mt-0.5 grid h-8 place-items-center rounded-full text-[11.5px] font-semibold transition-colors duration-400 ${held ? "bg-mint text-mint-ink" : "bg-forest text-mint"}`}>
            {s.button}
          </div>
        </div>

        <div className="relative h-[170px] overflow-hidden rounded-[18px] bg-paper shadow-hairline">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full">
            <defs>
              <linearGradient id="hero-phone-fade" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--color-mint)" stopOpacity=".9" />
                <stop offset="1" stopColor="var(--color-mint)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[60, 110].map((y) => (
              <line key={y} x1="0" x2={W} y1={y} y2={y} stroke="var(--color-grid)" vectorEffect="non-scaling-stroke" />
            ))}
            <line x1={CHART.eventX} x2={CHART.eventX} y1="22" y2={H} stroke="var(--color-sky-ink)" strokeDasharray="3 4" opacity=".45" vectorEffect="non-scaling-stroke" />
            <line
              x1={CHART.latchX}
              x2={CHART.latchX}
              y1="22"
              y2={H}
              stroke="var(--color-chart-guide)"
              strokeDasharray="3 4"
              vectorEffect="non-scaling-stroke"
              className={`transition-opacity duration-600 ${showsHeld ? "opacity-100" : "opacity-0"}`}
            />
            <path d={CHART.before} fill="none" stroke="var(--color-ink-2)" strokeWidth="1.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            <g className="lnd-reveal">
              <path
                d={`M${CHART.latchX} ${CHART.heldY} L${CHART.endX} ${CHART.heldY} L${CHART.endX} ${H} L${CHART.latchX} ${H} Z`}
                fill="url(#hero-phone-fade)"
                className={`transition-opacity duration-600 ${held ? "opacity-100" : scene === "free" ? "opacity-20" : "opacity-0"}`}
              />
              <path d={CHART.after} fill="none" stroke="var(--color-chart-market)" strokeWidth="1.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              <path
                d={`M${CHART.latchX} ${CHART.heldY} L${CHART.endX} ${CHART.heldY}`}
                fill="none"
                stroke="var(--color-forest)"
                strokeWidth="3"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                className={`transition-opacity duration-600 ${held ? "opacity-100" : scene === "free" ? "opacity-20" : "opacity-0"}`}
              />
            </g>
          </svg>
          <span className="absolute top-[7px] -translate-x-1/2 rounded-full bg-sky px-[7px] py-0.5 text-[9px] font-semibold whitespace-nowrap text-sky-ink" style={{ left: pct(CHART.eventX, W) }}>
            Fed
          </span>
          <span
            className={`lnd-click absolute size-2.5 -translate-1/2 rounded-full bg-forest shadow-[0_0_0_2.5px_var(--color-paper)] transition-transform duration-450 ease-spring ${showsHeld ? "scale-100" : "scale-0"}`}
            style={{ left: pct(CHART.latchX, W), top: pct(CHART.heldY, H) }}
          />
          <span
            className={`absolute right-2 -translate-y-1/2 rounded-full bg-forest px-2 py-[3px] text-[10px] font-semibold whitespace-nowrap text-white shadow-held transition-opacity duration-500 ${scene === "hold" ? "opacity-100" : "opacity-0"}`}
            style={{ top: `calc(${pct(CHART.heldY, H)} - 14px)` }}
          >
            $1,165
          </span>
          <span
            className={`absolute right-2 -translate-y-1/2 rounded-full bg-paper px-2 py-[3px] text-[10px] font-semibold whitespace-nowrap text-ink-2 shadow-pill transition-opacity duration-500 ${scene === "hold" || scene === "free" ? "opacity-100" : "opacity-0"}`}
            style={{ top: pct(CHART.endY, H) }}
          >
            SOL ${CHART.endPrice.toLocaleString("en-US")}
          </span>
        </div>

        <dl className="grid grid-cols-3">
          {[
            ["Value held", s.held],
            ["Earning", s.earn],
            ["Saved", s.saved],
          ].map(([label, value], i) => (
            <div key={label} className={`grid ${i ? "border-l border-chart-guide pl-2" : "pl-0.5"}`}>
              <dt className="text-[9px] text-muted">{label}</dt>
              <dd className="font-display text-[15px] leading-[1.15] font-medium">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="absolute inset-x-0 bottom-0 grid h-[66px] grid-cols-5 bg-white/90 px-2 pt-[7px] pb-5 shadow-[0_-1px_0_var(--color-line)] backdrop-blur-md">
          {TABS.map((tab, i) => (
            <span key={tab} className={`grid justify-items-center gap-px text-[8.5px] leading-none font-semibold ${i === 0 ? "text-mint-ink" : "text-muted"}`}>
              <span className={`grid h-6 w-[34px] place-items-center rounded-[10px] ${i === 0 ? "bg-mint" : ""}`}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className="size-[17px]">
                  {i === 0 ? TAB_ICONS[i].filled : TAB_ICONS[i].outline}
                </svg>
              </span>
              {tab}
            </span>
          ))}
        </div>
        <span className="absolute bottom-[7px] left-1/2 z-[2] h-1 w-[100px] -translate-x-1/2 rounded-full bg-ink" />
      </div>
    </div>
  );
}
