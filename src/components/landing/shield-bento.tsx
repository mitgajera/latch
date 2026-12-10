"use client";

import { useCallback, useId, useState, type CSSProperties } from "react";
import { usd } from "@/lib/client/format";
import { dropPercentText } from "@/lib/client/gauge";
import { closeDayText } from "@/lib/events/gauge";
import { annualizedPercent, formatAnnualPercent } from "@/lib/latch/rate";
import { Ico, Roll, Tok, type TokName } from "./icons";
import { exampleFloor, splitLeft, timeline, timelineLabels, TIMELINE_DAYS } from "./landing-data";
import { useEvery } from "./motion";
import { solPrice, useMarket } from "./use-market";
import { momentName, nextMoment, useDropOdds, useMinute, useStakeYieldRange } from "./use-live";

const at = (days: number) => `calc(14px + (100% - 28px) * ${days} / ${TIMELINE_DAYS})`;

function EventTile() {
  const now = useMinute();
  const moment = now === null ? null : nextMoment(now);
  const left = moment && now !== null ? splitLeft(moment.at, now) : null;
  const parts: [number, string][] | null = left ? (left.days > 0 ? [[left.days, "d"], [left.hours, "h"]] : [[left.hours, "h"], [left.minutes, "m"]]) : null;
  const line = now === null ? null : timeline(now);
  return (
    <article className="b b1 reveal">
      <span className="b-l">
        <Ico name="cal" />
        Event Shield
      </span>
      <div className="b-row">
        <div>
          <h3>Latched before every Fed and CPI.</h3>
          <p style={{ marginTop: 8 }}>Half an hour before. Lets go 2, 6 or 24 hours after, your pick.</p>
        </div>
        <div>
          <div className="cd tab">
            {parts
              ? parts.map(([value, unit]) => (
                  <span key={unit}>
                    {value}
                    <small>{unit}</small>
                  </span>
                ))
              : "‒"}
          </div>
          <small className="cd-l">until the {moment ? momentName(moment) : "next moment"}</small>
        </div>
      </div>
      <div className="tl" aria-hidden="true">
        {line?.marks.map((mark) => (
          <span key={mark.id} className="tl-bar" style={{ left: at(mark.position - 0.22), width: `calc((100% - 28px) * .45 / ${TIMELINE_DAYS})` }} />
        ))}
        {line &&
          timelineLabels(line.marks).map((label) => (
            <span key={label.id} className="tl-lab" style={{ left: at(label.position) }}>
              {label.text}
            </span>
          ))}
        <div className="tl-days">
          {line?.days.map((day, i) => (
            <span key={i}>{day}</span>
          ))}
        </div>
        <span className="tl-sweep" />
      </div>
    </article>
  );
}

function OddsTile() {
  const now = useMinute();
  const odds = useDropOdds();
  const day = odds && now !== null ? closeDayText(new Date(odds.closesAt).toISOString(), now) : "today";
  return (
    <article className="b b2 reveal">
      <span className="b-l">
        <Ico name="odds" />
        Odds Shield
      </span>
      <div className="odds-big">
        <span className="huge tab">{odds ? <Roll text={dropPercentText(odds)} /> : "‒"}</span>
      </div>
      <p>Chance of a 10% drop {day}. Latch steps in when it passes your line.</p>
      <div style={{ paddingTop: 16 }}>
        <div className="meter" style={{ "--w": `${odds ? Math.min(100, Math.max(1, odds.percent)) : 0}%` } as CSSProperties}>
          <i />
          <em />
        </div>
      </div>
      <a className="src" href={odds?.url ?? "https://kalshi.com/markets/kxsold"} target="_blank" rel="noreferrer">
        <Tok name={odds?.source === "Polymarket" ? "polymarket" : "kalshi"} className="xs" title={odds?.source ?? "Kalshi"} />
        From {odds?.source ?? "Kalshi"}, every minute
      </a>
    </article>
  );
}

function PriceTile() {
  const { market } = useMarket();
  const price = solPrice(market);
  const floor = price === null ? null : `$${exampleFloor(price)}`;
  const fade = `lnd-floor-${useId()}`;
  return (
    <article className="b b3 reveal">
      <span className="b-l">
        <Ico name="floor" />
        Price Shield
      </span>
      <div className="huge tab">
        {floor ?? "‒"}
        <small>floor</small>
      </div>
      <p>If SOL falls to your price, Latch locks it before it falls further.</p>
      <div className="floor" aria-hidden="true">
        <svg viewBox="0 0 300 130" preserveAspectRatio="none">
          <defs>
            <linearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#cdeedd" stopOpacity=".9" />
              <stop offset="1" stopColor="#cdeedd" stopOpacity="0" />
            </linearGradient>
          </defs>
          <line x1="0" x2="300" y1="40" y2="40" className="fl-grid" />
          <line x1="0" x2="300" y1="76" y2="76" className="fl-floor" />
          <line x1="0" x2="300" y1="112" y2="112" className="fl-grid" />
          <path className="fl-area" fill={`url(#${fade})`} d="M170 76 L300 76 L300 130 L170 130 Z" />
          <path className="fl-mkt" d="M0 22 L18 18 L36 27 L54 20 L74 30 L92 26 L110 40 L128 48 L146 58 L162 70 L170 76" />
          <path className="fl-after" d="M170 76 L186 90 L204 86 L222 100 L240 96 L258 110 L278 104 L300 118" />
          <path className="fl-held" d="M170 76 L300 76" />
        </svg>
        <span className="fl-tag" style={{ top: "58.5%" }}>
          {floor ?? "Your floor"}
        </span>
        <span className="fl-dot" style={{ left: "56.7%", top: "58.5%" }} />
        <span className="fl-lock" style={{ left: "56.7%", top: "58.5%" }}>
          <Ico name="lock" />
          Latched at {floor ?? "your floor"}
        </span>
        <span className="fl-end" style={{ top: "90.8%" }}>
          SOL keeps falling
        </span>
      </div>
    </article>
  );
}

function EarnTile() {
  const { market, failed } = useMarket();
  const annual = market ? formatAnnualPercent(annualizedPercent(market.hourlyFundingRate)) : null;
  const level = market ? annualizedPercent(market.hourlyFundingRate) : 9.8;
  const y = Math.min(64, Math.max(6, 66 - (level / 14) * 60)).toFixed(1);
  const line = `M0 ${y} L600 ${y}`;
  return (
    <article className="b b4 dark reveal">
      <span className="b-l">
        <Ico name="earn" />
        Earn while latched
      </span>
      <div className="b-row">
        <div>
          <div className="huge tab">
            {annual ? annual.replace("%", "") : "‒"}
            <small>% a year</small>
          </div>
          <p style={{ marginTop: 10 }}>
            Latched SOL earns a little each hour, paid into your own Phoenix account.
          </p>
        </div>
        <div>
          <small className="ticker-l">SOL price on Phoenix</small>
          <div className="ticker">{market ? <Roll text={usd(market.markPriceMicroUsd)} /> : "‒"}</div>
        </div>
      </div>
      <svg className="rate-sp" viewBox="0 0 600 70" preserveAspectRatio="none" aria-hidden="true">
        <path className="a" d={`${line} L600 70 L0 70 Z`} />
        <path className="l" d={line} />
      </svg>
      <div className="via">
        <Tok name="phoenix" />
        {failed ? "Phoenix is not answering right now" : "Paid on Phoenix · rate changes hourly"}
      </div>
    </article>
  );
}

const STAKED: TokName[] = ["jitosol", "hsol", "msol", "jupsol", "inf", "bsol"];

function StakeTile() {
  const range = useStakeYieldRange();
  return (
    <article className="b b5 reveal">
      <span className="b-l">
        <Ico name="stack" />
        While your SOL is free
      </span>
      <h3>It still earns, staked.</h3>
      <div className="fan" aria-label="JitoSOL, hSOL, mSOL, JupSOL, INF, bSOL">
        {STAKED.map((name, k) => (
          <Tok key={name} name={name} style={{ "--k": k } as CSSProperties} />
        ))}
      </div>
      <p>
        Pick JitoSOL, hSOL, mSOL, JupSOL, INF or bSOL{range ? ` at about ${range} a year` : ""}. Latch swaps back when you latch or ask.
      </p>
    </article>
  );
}

const STOPS = [25, 50, 75, 100];

function UnlatchTile() {
  const [stop, setStop] = useState(1);
  const next = useCallback(() => setStop((i) => (i + 1) % STOPS.length), []);
  useEvery(1800, next);
  const p = STOPS[stop];
  return (
    <article className="b b6 reveal">
      <span className="b-l">
        <Ico name="open" />
        Unlatch
      </span>
      <h3>Any time, all or part.</h3>
      <div className="demo" aria-hidden="true" style={{ "--p": `${p}%` } as CSSProperties}>
        <span className="track" />
        <span className="fill" />
        {STOPS.map((left) => (
          <span key={left} className="tick" style={{ left: `${left}%` }} />
        ))}
        <span className="thumb" />
        <span className="bub">{p === 100 ? "All" : `${p}%`}</span>
      </div>
      <div className="demo-l" aria-hidden="true">
        <span>0</span>
        <span>25%</span>
        <span>50%</span>
        <span>75%</span>
        <span>All</span>
      </div>
      <p>No lockup. Most of it is back right away, the rest once settlement clears.</p>
    </article>
  );
}

export function ShieldBento() {
  return (
    <section id="shields" style={{ paddingTop: 20 }}>
      <div className="wrap">
        <div className="sec-h reveal">
          <h2>
            <span className="m">Phoenix protects. Prediction markets decide.</span>
            Set your shields once.
          </h2>
        </div>
        <div className="bento">
          <EventTile />
          <OddsTile />
          <PriceTile />
          <EarnTile />
          <StakeTile />
          <UnlatchTile />
        </div>
      </div>
    </section>
  );
}
