"use client";

import Link from "next/link";
import { dropPercentText } from "@/lib/client/gauge";
import { closeDayText } from "@/lib/events/gauge";
import { EXAMPLE_PRICE, exampleLatchedText, HeroPhone, useLoopingScene } from "./hero-phone";
import { Ico, Roll, Tok } from "./icons";
import { eventDay, eventTime } from "./landing-data";
import { solPrice, useMarket } from "./use-market";
import { momentName, nextMoment, shortLeft, useDropOdds, useMinute } from "./use-live";

export function Hero() {
  const now = useMinute();
  const next = now === null ? null : nextMoment(now);
  const odds = useDropOdds();
  const scene = useLoopingScene();
  const { market } = useMarket();

  return (
    <div className="hero">
      <div className="h-in">
        <a className="kick" href="#next">
          <span className="k-ic">
            <Ico name="cal" />
          </span>
          <span className="k-t">
            <b>{next ? momentName(next) : "Fed and CPI"}</b>
            <span>{next ? eventDay(next.at) : "on the calendar"}</span>
          </span>
          <span className="k-cd">
            <i />
            {next && now !== null ? (
              <>
                in <b className="tab">{shortLeft(next.at, now)}</b>
              </>
            ) : (
              "watched"
            )}
          </span>
        </a>
        <h1>
          <span className="m">SOL moves.</span>
          <span>
            Your <span className="hl">dollars</span> don&apos;t have to.
          </span>
        </h1>
        <p className="lede">
          Latch reads the calendar and the odds on World, Kalshi and Polymarket, locks your SOL&apos;s dollar value before the big moments, earns while it holds, and lets go after.
        </p>
        <div className="cta">
          <Link className="btn btn-forest press" href="/app">
            Open app
            <Ico name="arrow" />
          </Link>
          <a className="btn btn-ghost press" href="#story">
            See how it works
          </a>
        </div>
        <ul className="trust">
          <li>
            <span className="t-ic">
              <Ico name="wallet" />
            </span>
            <span>
              <b>You keep the SOL</b>
              <small>In your own account</small>
            </span>
          </li>
          <li>
            <span className="t-ic">
              <Ico name="open" />
            </span>
            <span>
              <b>Unlatch any time</b>
              <small>All or part, one tap</small>
            </span>
          </li>
          <li>
            <span className="t-ic">
              <Ico name="lock" />
            </span>
            <span>
              <b>Never withdraws</b>
              <small>Blocked on chain</small>
            </span>
          </li>
        </ul>
      </div>

      <div className="stage" aria-label="The Latch app on a phone">
        <div className="float f1">
          <span className="f-ic">
            <Ico name="odds" />
          </span>
          <span>
            <small>Chance of a 10% drop {odds && now !== null ? closeDayText(new Date(odds.closesAt).toISOString(), now) : "today"}</small>
            <span className="big tab">{odds ? <Roll text={dropPercentText(odds)} /> : "‒"}</span>
          </span>
          <span style={{ display: "flex", gap: 3, marginLeft: 4 }}>
            <Tok name={odds?.source === "Polymarket" ? "polymarket" : "kalshi"} className="xs" title={odds?.source ?? "Kalshi"} />
          </span>
        </div>
        <div className="float f2">
          <span className="f-ic" style={{ background: "var(--mint)", color: "var(--forest)" }}>
            <Ico name="cal" />
          </span>
          <span>
            <b>{next ? momentName(next) : "Fed and CPI"}</b>
            <small>{next ? `${eventDay(next.at)} · ${eventTime(next.at)}` : "On the calendar"}</small>
          </span>
          <span className="tag on" style={{ marginLeft: 6 }}>
            Shielded
          </span>
        </div>
        <div className="float f3">
          <span className="ok">
            <Ico name="check" />
          </span>
          <span style={{ fontWeight: 500 }}>Latched {exampleLatchedText(solPrice(market) ?? EXAMPLE_PRICE)}</span>
          <span className="ex">Example</span>
        </div>
        <HeroPhone scene={scene} />
      </div>
    </div>
  );
}
