"use client";

import { useEffect, useState } from "react";
import { GLYPHS, Glyph } from "@/components/kit";
import { usd } from "@/lib/client/format";
import { chanceText } from "@/lib/events/gauge";
import { annualizedPercent, formatAnnualPercent } from "@/lib/latch/rate";
import { container, sectionTitle } from "./styles";
import { useMarket } from "./use-market";
import { momentName, nextMoment, shortLeft, useDropOdds, useMinute } from "./use-live";

const STEP_MS = 4200;

type Tag = { text: string; on?: boolean; sky?: boolean } | null;

function TagChip({ tag }: { tag: Tag }) {
  if (!tag) return null;
  const tone = tag.on ? "bg-mint text-mint-ink" : tag.sky ? "bg-sky text-sky-ink" : "bg-card text-ink-2";
  return <span className={`tabular inline-flex h-7 items-center rounded-full px-3 text-[12.5px] font-semibold ${tone}`}>{tag.text}</span>;
}

// One shielded moment told in four steps, with the live calendar, odds, price and rate on each.
export function Story() {
  const now = useMinute();
  const { market } = useMarket();
  const odds = useDropOdds();
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setActive((i) => (i + 1) % 4), STEP_MS);
    return () => clearInterval(timer);
  }, []);

  const moment = now === null ? null : nextMoment(now);
  const annual = market ? formatAnnualPercent(annualizedPercent(market.hourlyFundingRate)) : null;
  const costs = annual?.startsWith("-") ?? false;

  const steps: { label: string; title: string; body: string; tags: Tag[] }[] = [
    {
      label: "Watching",
      title: "Latch watches the calendar and the odds.",
      body: "Your SOL is free. Latch sees the next Fed decision or CPI report coming, and reads what Kalshi prices for a big fall.",
      tags: [
        moment && now !== null ? { text: `${momentName(moment)} in ${shortLeft(moment.at, now)}`, sky: true } : null,
        odds ? { text: `${chanceText(odds.percent)} chance of a 10% fall` } : null,
      ],
    },
    {
      label: "Latched",
      title: "Half an hour before, it latches.",
      body: "The dollar value of your SOL is locked in your own Phoenix account. You keep the SOL. One tap or one rule, same result.",
      tags: [market ? { text: `SOL at ${usd(market.markPriceMicroUsd)} now`, on: true } : null],
    },
    {
      label: "Holding",
      title: "SOL swings. You don't.",
      body: "The market moves through the announcement. Your dollar value stays flat, and earns a little each hour while it holds.",
      tags: [annual ? { text: costs ? `Costs ${annual.slice(1)} a year now` : `Earning ${annual} a year now`, on: !costs } : null],
    },
    {
      label: "Let go",
      title: "After, it lets go.",
      body: "Two, six or 24 hours later, your pick, your SOL moves with the market again. Every move has a Solscan link.",
      tags: [{ text: "Unlatch any time, all or part" }],
    },
  ];

  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-8 py-24 lg:py-32">
      <div className={container}>
        <div className="mx-auto max-w-[760px] text-center">
          <h2 id="how-title" className={sectionTitle}>
            <span className="block text-muted">One moment, four steps.</span>
            Autopilot does the work.
          </h2>
          <p className="mx-auto mt-5 max-w-[54ch] text-[17px] leading-relaxed text-ink-2">
            What Event Shield does around a Fed decision or CPI report, even while you sleep.
          </p>
        </div>
        <ol className="mt-12 grid gap-3.5 md:grid-cols-2 xl:grid-cols-4">
          {steps.map((step, i) => (
            <li
              key={step.label}
              aria-current={i === active ? "step" : undefined}
              className={`flex flex-col rounded-[24px] bg-paper p-[22px] transition-shadow duration-500 lg:p-[26px] ${
                i === active ? "shadow-[0_0_0_1.5px_var(--color-forest),0_30px_60px_-36px_rgba(15,61,48,.45)]" : "shadow-[0_0_0_1px_var(--color-line)]"
              }`}
            >
              <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-muted">
                <i className={`grid size-[26px] place-items-center rounded-full text-[12px] not-italic transition-colors duration-500 ${i === active ? "bg-forest text-mint" : "bg-card text-ink-2"}`}>
                  {i + 1}
                </i>
                {step.label}
              </span>
              <h3 className="mt-3 font-display text-[26px] leading-[1.1] font-medium tracking-[-0.03em] text-balance">{step.title}</h3>
              <p className="mt-2 text-[15.5px] leading-relaxed text-ink-2">{step.body}</p>
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                {step.tags.map((tag, k) => (
                  <TagChip key={k} tag={tag} />
                ))}
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[13px] text-muted">
          <Glyph className="size-4">{GLYPHS.lock}</Glyph>
          Autopilot can latch and unlatch. It can never withdraw.
        </p>
      </div>
    </section>
  );
}
