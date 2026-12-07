"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { ArrowIcon, ShieldIcon } from "@/components/icons";
import { countdown, upcomingEvents } from "@/lib/events/calendar";
import { container } from "./styles";

const MINUTE = 60_000;
const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const weekdayFormat = new Intl.DateTimeFormat("en-US", { weekday: "long", hour: "numeric", minute: "2-digit", timeZoneName: "short" });

// The time to the minute, in the browser only, so dates show in the visitor's own time zone and the
// server never renders a countdown that is stale by the time it arrives.
function subscribeClock(onChange: () => void) {
  const timer = setInterval(onChange, 15_000);
  return () => clearInterval(timer);
}
const readClock = () => Math.floor(Date.now() / MINUTE) * MINUTE;

function useNow(): number | null {
  return useSyncExternalStore(subscribeClock, readClock, () => null);
}

export function ShieldSection() {
  const now = useNow();
  const events = now === null ? null : upcomingEvents(now, 3);

  return (
    <section id="shields" aria-labelledby="shield-title" className="scroll-mt-8 bg-sky text-sky-ink">
      <div className={`${container} grid gap-14 py-24 lg:grid-cols-12 lg:gap-10 lg:py-32`}>
        <div className="flex flex-col items-start gap-6 lg:col-span-5">
          <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-sky-ink text-sky">
            <ShieldIcon className="size-6" />
          </span>
          <h2 id="shield-title" className="font-display text-[34px] leading-[1.02] font-medium tracking-[-0.035em] text-balance sm:text-[44px] lg:text-[52px]">
            Event Shield guards your SOL through the big moments.
          </h2>
          <p className="max-w-[460px] text-[17px] leading-relaxed">
            A US interest rate decision or an inflation report can swing SOL within minutes. Event Shield shows what is
            coming, so you can latch before, and reminds you to unlatch after.
          </p>
          <Link
            href="/app"
            className="mt-2 inline-flex h-12 items-center gap-2 rounded-full bg-sky-ink px-5 text-[15px] font-medium text-paper transition-[transform,background-color] duration-200 ease-out hover:bg-sky-ink/90 active:scale-[.97] motion-reduce:transition-none"
          >
            See what is ahead
            <ArrowIcon className="size-4" />
          </Link>
        </div>

        <div className="lg:col-span-7 lg:pt-14">
          <h3 className="text-[15px] font-medium text-sky-ink/75">Coming up</h3>
          <ol className="mt-4 border-b border-sky-ink/15" aria-busy={events === null}>
            {(events ?? [null, null, null]).map((event, i) => (
              <li key={event?.id ?? i} className="grid grid-cols-[5.5rem_1fr] items-baseline gap-x-5 gap-y-1 border-t border-sky-ink/15 py-6 sm:grid-cols-[8rem_1fr_auto]">
                {event && now !== null ? (
                  <>
                    <span className="tabular font-display text-[30px] leading-none font-medium tracking-[-0.03em] sm:text-[40px]">{dayFormat.format(event.at)}</span>
                    <span className="flex flex-col gap-1">
                      <span className="font-display text-[19px] leading-tight font-medium tracking-[-0.015em] sm:text-[21px]">{event.title}</span>
                      <span className="text-[14px] text-sky-ink/75">{weekdayFormat.format(event.at)}</span>
                    </span>
                    <span className="tabular col-start-2 text-[14px] font-medium sm:col-start-auto sm:text-right">{countdown(event.at, now)}</span>
                  </>
                ) : (
                  <>
                    <span aria-hidden="true" className="h-8 w-20 rounded-lg bg-sky-ink/10" />
                    <span aria-hidden="true" className="h-5 w-48 rounded bg-sky-ink/10" />
                  </>
                )}
              </li>
            ))}
            {events?.length === 0 && <li className="border-t border-sky-ink/15 py-6 text-[16px]">No announcements on the calendar right now.</li>}
          </ol>
        </div>
      </div>
    </section>
  );
}
