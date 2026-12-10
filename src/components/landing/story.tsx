"use client";

import { useEffect, useRef, useState } from "react";
import { usd } from "@/lib/client/format";
import { dropPercentText } from "@/lib/client/gauge";
import { chanceText } from "@/lib/events/gauge";
import { annualizedPercent, formatAnnualPercent } from "@/lib/latch/rate";
import { HeroPhone, SCENES } from "./hero-phone";
import { useMarket } from "./use-market";
import { nextMoment, shortLeft, useDropOdds, useMinute } from "./use-live";

type Tag = { text: string; tone?: "on" | "sky" } | null;

// One shielded moment in four steps. The sticky phone shows whichever step is in the middle of the screen.
export function Story() {
  const now = useMinute();
  const { market } = useMarket();
  const odds = useDropOdds();
  const [active, setActive] = useState(0);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const steps = Array.from(list.current?.children ?? []);
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActive(steps.indexOf(entry.target));
        }),
      { rootMargin: "-45% 0px -45% 0px" },
    );
    steps.forEach((step) => observer.observe(step));
    return () => observer.disconnect();
  }, []);

  const moment = now === null ? null : nextMoment(now);
  const annual = market ? formatAnnualPercent(annualizedPercent(market.hourlyFundingRate)) : null;
  const costs = annual?.startsWith("-") ?? false;

  const steps: { label: string; title: string; body: string; tags: Tag[] }[] = [
    {
      label: "Watching",
      title: "Latch watches the calendar and the odds.",
      body: "Your SOL is free. Latch sees the next Fed decision or CPI report coming, and reads what Kalshi and Polymarket price for a big fall.",
      tags: [
        moment && now !== null ? { text: `${moment.kind === "rates" ? "Fed" : "CPI"} in ${shortLeft(moment.at, now)}`, tone: "sky" } : null,
        odds ? { text: `${odds.atMost ? `under ${dropPercentText(odds).slice(1)}` : chanceText(odds.percent)} chance of a big drop` } : null,
      ],
    },
    {
      label: "Latched",
      title: "Half an hour before, it latches.",
      body: "Your SOL's dollar value is locked in your own Phoenix account. You keep the SOL. One tap or one rule, same result.",
      tags: [market ? { text: `SOL at ${usd(market.markPriceMicroUsd)} now`, tone: "on" } : null, { text: "30 min before" }],
    },
    {
      label: "Holding and earning",
      title: "SOL swings. You don't.",
      body: "The market moves through the announcement. Your dollar value stays flat, and earns a little each hour while it holds.",
      tags: [annual ? { text: costs ? `Costs ${annual.slice(1)} a year now` : `Earning ${annual} a year now`, tone: costs ? undefined : "on" } : null],
    },
    {
      label: "Let go",
      title: "After, it lets go.",
      body: "Two, six or 24 hours later, your pick, your SOL moves with the market again. Every move has a Solscan link.",
      tags: [{ text: "Unlatch any time, all or part", tone: "on" }, { text: "2, 6 or 24 hours" }],
    },
  ];

  return (
    <section id="story">
      <div className="wrap">
        <div className="sec-h reveal">
          <h2>
            <span className="m">One moment, four steps.</span>
            Autopilot does the work.
          </h2>
          <p className="sec-p">What Event Shield does around a Fed decision or CPI report, even while you sleep.</p>
        </div>
        <div className="story">
          <div className="story-ph">
            <HeroPhone scene={SCENES[active]} still />
          </div>
          <ol className="steps" ref={list}>
            {steps.map((step, i) => (
              <li key={step.label} className={`step${i === active ? " act" : ""}`} aria-current={i === active ? "step" : undefined}>
                <span className="n">
                  <i>{i + 1}</i>
                  {step.label}
                </span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
                <div className="meta">
                  {step.tags.map((tag, k) =>
                    tag ? (
                      <span key={k} className={`tag${tag.tone ? ` ${tag.tone}` : ""}`}>
                        {tag.text}
                      </span>
                    ) : null,
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
