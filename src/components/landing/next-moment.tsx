"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { GLYPHS, Glyph } from "@/components/kit";
import { upcomingEvents } from "@/lib/events/calendar";
import { container, primaryButton } from "./styles";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function subscribeMinute(onTick: () => void) {
  const timer = setInterval(onTick, MINUTE);
  return () => clearInterval(timer);
}
const readMinute = () => Math.floor(Date.now() / MINUTE) * MINUTE;
const serverMinute = () => null;

const pad = (n: number) => String(n).padStart(2, "0");

// The page's closing call: a live countdown to the next Fed decision, or the next CPI report when no
// Fed date is on the calendar. The clock only exists in the browser, so the figures fill in after hydration.
export function NextMoment() {
  const now = useSyncExternalStore(subscribeMinute, readMinute, serverMinute);
  const upcoming = now === null ? [] : upcomingEvents(now, 6);
  const next = upcoming.find((event) => event.kind === "rates") ?? upcoming[0] ?? null;
  const name = next?.kind === "inflation" ? "CPI report" : "Fed decision";
  const left = next && now !== null ? Math.max(0, next.at - now) : null;
  const parts = [
    { value: left === null ? "--" : pad(Math.floor(left / DAY)), unit: "days" },
    { value: left === null ? "--" : pad(Math.floor((left % DAY) / HOUR)), unit: "hours" },
    { value: left === null ? "--" : pad(Math.floor((left % HOUR) / MINUTE)), unit: "minutes" },
  ];

  return (
    <div className={`${container} flex flex-col items-start gap-6 pt-24 lg:pt-36`}>
      <h2 className="font-display text-[34px] leading-[1.02] font-medium tracking-[-0.035em] text-forest-soft sm:text-[44px] lg:text-[56px]">
        The next {name} is in
      </h2>
      <div role="timer" aria-label={`Time until the next ${name}`} className="flex gap-2.5 sm:gap-3.5">
        {parts.map((part) => (
          <div key={part.unit} className="grid min-w-[84px] justify-items-center rounded-[20px] bg-paper/[.06] px-4 pt-3 pb-2.5 ring-1 ring-paper/10 sm:min-w-[120px] sm:px-6">
            <b className="tabular font-display text-[44px] leading-none font-medium tracking-[-0.04em] sm:text-[72px]">{part.value}</b>
            <small className="mt-1.5 text-[12.5px] text-forest-soft">{part.unit}</small>
          </div>
        ))}
      </div>
      <p className="font-display text-[34px] leading-[1.02] font-medium tracking-[-0.035em] text-mint sm:text-[44px] lg:text-[56px]">Be latched for it.</p>
      <div className="flex flex-wrap gap-3">
        <Link href="/app" className={`${primaryButton} h-14 gap-2 px-7 text-[17px]`}>
          Open app
          <Glyph className="size-[18px]">{GLYPHS.arrow}</Glyph>
        </Link>
        <Link
          href="/#how"
          className="inline-flex h-14 items-center rounded-full px-7 text-[17px] font-medium text-paper ring-1 ring-paper/25 transition-colors hover:bg-paper/10 focus-visible:outline-mint"
        >
          How it works
        </Link>
      </div>
    </div>
  );
}
