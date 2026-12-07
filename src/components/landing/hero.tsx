"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Figure } from "@/components/figure";
import { GLYPHS, Glyph } from "@/components/kit";
import { upcomingEvents, type MarketEvent } from "@/lib/events/calendar";
import { annualizedPercent } from "@/lib/latch/rate";
import { HeroPhone } from "./hero-phone";
import { container } from "./styles";
import { useMarket } from "./use-market";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const dayFormat = new Intl.DateTimeFormat("en-US", { weekday: "short", day: "numeric", month: "short" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York", timeZoneName: "short" });

// The clock only exists in the browser, so the countdowns render after hydration.
function subscribeMinute(onTick: () => void) {
  const timer = setInterval(onTick, MINUTE);
  return () => clearInterval(timer);
}
const readMinute = () => Math.floor(Date.now() / MINUTE) * MINUTE;
const serverMinute = () => null;

function useMinute(): number | null {
  return useSyncExternalStore(subscribeMinute, readMinute, serverMinute);
}

function shortLeft(at: number, now: number): string {
  const left = Math.max(0, at - now);
  if (left >= DAY) return `${Math.floor(left / DAY)}d ${Math.floor((left % DAY) / HOUR)}h`;
  if (left >= HOUR) return `${Math.floor(left / HOUR)}h ${Math.floor((left % HOUR) / MINUTE)}m`;
  return `${Math.max(1, Math.floor(left / MINUTE))}m`;
}

function eventName(event: MarketEvent): string {
  return event.kind === "rates" ? "Fed decision" : "CPI report";
}

const TRUST = [
  { icon: GLYPHS.user, title: "You keep the SOL", hint: "In your own account" },
  { icon: GLYPHS.open, title: "Unlatch any time", hint: "All or part, one tap" },
  { icon: GLYPHS.lock, title: "Never withdraws", hint: "Blocked on chain" },
];

const float = "lnd-float absolute z-[2] flex items-center gap-2.5 rounded-[18px] bg-white/92 py-2.5 pr-3.5 pl-2.5 text-[13px] whitespace-nowrap shadow-float backdrop-blur-[10px] max-md:scale-[.86]";

export function Hero() {
  const now = useMinute();
  const next = now !== null ? upcomingEvents(now, 1)[0] : undefined;
  const { market } = useMarket();
  const rate = market ? annualizedPercent(market.hourlyFundingRate) : null;

  return (
    <section aria-labelledby="hero-title" className={`${container} lnd-hero relative isolate grid gap-10 pt-6 pb-10 lg:min-h-[calc(100svh-160px)] lg:grid-cols-2 lg:items-center lg:pt-9`}>
      <div className="stagger">
        <a
          href="#how"
          className="inline-flex h-11 items-center gap-2.5 rounded-full bg-paper px-[5px] text-sm text-ink-2 shadow-pill transition-[box-shadow,transform] duration-300 ease-out-expo hover:-translate-y-px hover:shadow-[0_0_0_1px_var(--color-chart-guide),0_10px_20px_-12px_rgba(0,0,0,.3)]"
        >
          <span className="grid size-[34px] place-items-center rounded-full bg-sky text-sky-ink">
            <Glyph className="size-[17px]">{GLYPHS.calendar}</Glyph>
          </span>
          <span className="inline-flex items-baseline gap-1.5">
            <b className="font-semibold text-ink">{next ? eventName(next) : "Big moments"}</b>
            <span className="text-muted max-sm:hidden">{next ? dayFormat.format(next.at) : "on the calendar"}</span>
          </span>
          <span className="inline-flex h-[34px] min-w-[86px] items-center gap-1.5 rounded-full bg-forest pr-[13px] pl-[11px] text-[13.5px] text-mint">
            <i aria-hidden="true" className="size-[7px] rounded-full bg-mint motion-safe:animate-ping-soft" />
            {next && now !== null ? (
              <>
                in <b className="tabular font-semibold text-white">{shortLeft(next.at, now)}</b>
              </>
            ) : (
              "watched"
            )}
          </span>
        </a>

        <h1 id="hero-title" className="mt-[22px] font-display text-[48px] leading-[0.98] font-semibold tracking-[-0.05em] text-balance lg:text-[80px]">
          <span className="block bg-linear-to-r from-chart-market to-decor bg-clip-text pb-[.04em] font-normal tracking-[-0.04em] text-transparent">SOL moves.</span>
          <span className="block">
            Your <span className="lnd-under">dollars</span> don&apos;t have to.
          </span>
        </h1>
        <p className="mt-[18px] max-w-[34ch] text-[17.5px] text-pretty text-ink-2 lg:text-[19px]">
          Latch reads the calendar and the odds, holds your SOL at its dollar value before the big moments, earns while it holds, and lets go after.
        </p>
        <div className="mt-[26px] flex flex-wrap gap-2.5">
          <Link
            href="/app"
            className="press group inline-flex h-12 items-center gap-2 rounded-full bg-forest px-6 text-[15px] font-semibold text-mint shadow-held hover:bg-forest-hover"
          >
            Open app
            <Glyph className="size-[18px] transition-transform duration-300 ease-out-expo group-hover:translate-x-[3px]">{GLYPHS.arrow}</Glyph>
          </Link>
          <a
            href="#how"
            className="press inline-flex h-12 items-center rounded-full bg-paper px-6 text-[15px] font-semibold shadow-[0_0_0_1px_var(--color-chart-guide)] hover:shadow-[0_0_0_1px_var(--color-ink)]"
          >
            See how it works
          </a>
        </div>
        <ul className="mt-[30px] grid gap-3 sm:grid-cols-[repeat(3,auto)] sm:justify-start sm:gap-0">
          {TRUST.map((item, i) => (
            <li key={item.title} className={`flex items-center gap-2.5 ${i ? "sm:border-l sm:border-chart-guide sm:pl-[18px]" : ""} sm:pr-[18px]`}>
              <span className="grid size-8 flex-none place-items-center rounded-[10px] bg-mint text-forest">
                <Glyph className="size-4">{item.icon}</Glyph>
              </span>
              <span>
                <b className="block text-[13.5px] leading-tight font-semibold">{item.title}</b>
                <small className="block text-xs text-muted">{item.hint}</small>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="relative grid min-h-[620px] place-items-center md:min-h-[560px] lg:min-h-[640px]">
        <div className={`${float} top-1.5 -left-2.5 [animation-delay:700ms,0s] md:top-0 md:left-[calc(50%-260px)]`}>
          <span className="grid size-9 place-items-center rounded-xl bg-mint text-forest">
            <Glyph className="size-[18px]">{GLYPHS.bolt}</Glyph>
          </span>
          <span>
            <small className="block text-xs text-muted">Earning while latched</small>
            <span className="font-display text-[22px] leading-none font-medium tracking-[-0.02em]">
              {rate === null ? (
                "‒"
              ) : (
                <>
                  <Figure value={Math.round(rate * 10)} format={(tenths) => (tenths / 10).toFixed(1)} animate="enter" />
                  <small className="ml-0.5 inline text-[13px] text-muted">% a year</small>
                </>
              )}
            </span>
          </span>
        </div>
        <div className={`${float} top-[318px] -right-3.5 [animation-delay:900ms,-2s] md:top-[345px] md:right-[calc(50%-290px)]`}>
          <span className="grid size-9 place-items-center rounded-xl bg-sky text-sky-ink">
            <Glyph className="size-[18px]">{GLYPHS.calendar}</Glyph>
          </span>
          <span>
            <b className="block text-[13.5px] font-semibold">{next ? eventName(next) : "Fed and CPI"}</b>
            <small className="block text-xs text-muted">{next ? `${dayFormat.format(next.at)}, ${timeFormat.format(next.at)}` : "On the calendar"}</small>
          </span>
          <span className="ml-1.5 rounded-full bg-mint px-2 py-0.5 text-xs font-semibold text-mint-ink">Shielded</span>
        </div>
        <div className={`${float} bottom-[26px] -left-1 rounded-full bg-ink! py-2 pr-2 pl-3 text-white [animation-delay:2600ms,-4s] md:bottom-[70px] md:left-[calc(50%-250px)]`}>
          <span className="grid size-[22px] place-items-center rounded-full bg-mint text-mint-ink">
            <Glyph className="size-[13px] [stroke-width:2.6]">{GLYPHS.check}</Glyph>
          </span>
          <span className="font-medium">Latched $1,165.40</span>
          <span className="rounded-full bg-white/12 px-3 py-1.5 text-[12.5px] font-semibold text-mint">Example</span>
        </div>
        <HeroPhone />
      </div>
    </section>
  );
}
