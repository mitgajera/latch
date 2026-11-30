"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowIcon, ShieldIcon } from "./icons";
import { usd } from "@/lib/client/format";
import { chance, fetchOdds, type EventOddsJson, type OddsJson, type SolOddsJson } from "@/lib/client/odds";
import { countdown, eventById, upcomingEvents, type MarketEvent } from "@/lib/events/calendar";

const ODDS_REFRESH_MS = 60_000;
const CLOCK_TICK_MS = 15_000;
const MINUTE = 60_000;
const REMINDERS_KEY = "latch:unlatch-reminders";
const REMINDERS_CHANGED = "latch:unlatch-reminders-changed";

const dayFormat = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
const clockFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const shortDayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

// The time, to the minute. Null on the server so dates and countdowns render only in the browser,
// in the viewer's own time zone.
function subscribeClock(onChange: () => void) {
  const timer = setInterval(onChange, CLOCK_TICK_MS);
  return () => clearInterval(timer);
}
const readClock = () => Math.floor(Date.now() / MINUTE) * MINUTE;
const serverClock = () => null;

function useNow(): number | null {
  return useSyncExternalStore(subscribeClock, readClock, serverClock);
}

// Reminders live only in this browser, as a list of calendar event ids.
function subscribeReminders(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(REMINDERS_CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(REMINDERS_CHANGED, onChange);
  };
}

function readRemindersRaw(): string {
  try {
    return window.localStorage.getItem(REMINDERS_KEY) ?? "";
  } catch {
    return "";
  }
}

function parseReminders(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const ids: unknown = JSON.parse(raw);
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string" && eventById(id) !== undefined) : [];
  } catch {
    return [];
  }
}

function writeReminders(ids: string[]): boolean {
  try {
    if (ids.length) window.localStorage.setItem(REMINDERS_KEY, JSON.stringify(ids));
    else window.localStorage.removeItem(REMINDERS_KEY);
    window.dispatchEvent(new Event(REMINDERS_CHANGED));
    return true;
  } catch {
    return false;
  }
}

function useReminders() {
  const raw = useSyncExternalStore(subscribeReminders, readRemindersRaw, () => null);
  const ids = parseReminders(raw);
  const [failed, setFailed] = useState(false);
  const save = (next: string[]) => setFailed(!writeReminders(next));
  return {
    ids,
    ready: raw !== null,
    failed,
    add: (id: string) => save(ids.includes(id) ? ids : [...ids, id]),
    remove: (id: string) => save(ids.filter((other) => other !== id)),
  };
}

function useOdds(): OddsJson | null {
  const [odds, setOdds] = useState<OddsJson | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => fetchOdds(controller.signal).then((next) => !controller.signal.aborted && setOdds(next));
    load();
    const timer = setInterval(load, ODDS_REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);
  return odds;
}

function localDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// "at 5:00 PM today", "at 5:00 PM tomorrow" or "at 5:00 PM on Nov 22", in the viewer's time zone.
function whenCloses(closesAt: number, now: number): string {
  const time = clockFormat.format(closesAt);
  if (localDay(closesAt) === localDay(now)) return `at ${time} today`;
  // Tomorrow by the calendar, not now plus 24 hours, which misses on a 23 or 25 hour day.
  const today = new Date(now);
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime();
  if (localDay(closesAt) === localDay(tomorrow)) return `at ${time} tomorrow`;
  return `at ${time} on ${shortDayFormat.format(closesAt)}`;
}

function strike(microUsd: string): string {
  return usd(microUsd, { cents: BigInt(microUsd) % 1_000_000n !== 0n });
}

function SourceNote({ url }: { url: string }) {
  return (
    <p className="mt-1.5 text-xs text-muted">
      Source:{" "}
      <a href={url} target="_blank" rel="noopener noreferrer" className="font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink">
        Kalshi
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
      . Market odds, not advice.
    </p>
  );
}

function SolOddsLine({ odds, now }: { odds: SolOddsJson; now: number }) {
  return (
    <div className="mt-5 max-w-[520px] rounded-[18px] bg-sky px-[18px] py-3.5 text-sky-ink">
      <p className="text-[15px] leading-snug">
        Kalshi traders put <span className="tabular font-semibold">{chance(odds.probabilityPercent)}</span> on SOL being at{" "}
        <span className="tabular font-semibold">{strike(odds.strikeMicroUsd)}</span> or higher {whenCloses(Date.parse(odds.closesAt), now)}.
      </p>
      <SourceNote url={odds.url} />
    </div>
  );
}

function BellIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`flex-none ${className}`}>
      <path d="M6 16V11a6 6 0 1112 0v5l1.5 2h-15L6 16zM10 20.5a2 2 0 004 0" />
    </svg>
  );
}

function CheckIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`flex-none ${className}`}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function EventRow({
  event,
  now,
  odds,
  reminded,
  canRemind,
  onRemind,
  onForget,
}: {
  event: MarketEvent;
  now: number;
  odds: EventOddsJson | undefined;
  reminded: boolean;
  canRemind: boolean;
  onRemind: () => void;
  onForget: () => void;
}) {
  const titleId = `event-${event.id}`;
  const when = `${dayFormat.format(event.at)}, ${timeFormat.format(event.at)}`;
  // Setting or removing a reminder swaps one button for another. Focus follows to the new one so a
  // keyboard user is not dropped back at the top of the page.
  const toggled = useRef(false);
  const removeButton = useRef<HTMLButtonElement>(null);
  const remindButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!toggled.current) return;
    toggled.current = false;
    (reminded ? removeButton : remindButton).current?.focus();
  }, [reminded]);
  return (
    <li aria-labelledby={titleId} className="border-t border-line py-5 first:border-t-0 first:pt-1 last:pb-1">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="tabular text-[13px] text-muted">
            <time dateTime={new Date(event.at).toISOString()}>{when}</time>
          </div>
          <h3 id={titleId} className="mt-1 font-display text-[22px] leading-tight font-medium tracking-[-0.02em]">
            {event.title}
          </h3>
        </div>
        <span className="tabular mt-0.5 flex-none rounded-full bg-card px-2.5 py-1 text-xs font-medium whitespace-nowrap text-ink">
          {countdown(event.at, now)}
        </span>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">
        {event.detail}
        {event.tentative ? " The Fed lists this date as tentative." : ""}
      </p>
      {odds && (
        <div className="mt-3 rounded-[14px] bg-card px-3.5 py-2.5">
          <p className="text-sm leading-snug text-ink">
            Kalshi traders put <span className="tabular font-semibold">{chance(odds.probabilityPercent)}</span> on {odds.outcome}.
          </p>
          <SourceNote url={odds.url} />
        </div>
      )}
      {canRemind &&
        (reminded ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-[14px] bg-mint px-3.5 py-2.5 text-sm text-mint-ink">
            <span className="flex items-center gap-2 font-medium">
              <CheckIcon />
              We will remind you here to unlatch after this.
            </span>
            <button
              ref={removeButton}
              type="button"
              onClick={() => {
                toggled.current = true;
                onForget();
              }}
              className="text-[13px] underline decoration-mint-ink/40 underline-offset-2 transition-colors hover:decoration-mint-ink"
            >
              Remove reminder
              <span className="sr-only">
                {" "}
                for the {event.title}, {when}
              </span>
            </button>
          </div>
        ) : (
          <button
            ref={remindButton}
            type="button"
            onClick={() => {
              toggled.current = true;
              onRemind();
            }}
            className="mt-3 inline-flex h-10 items-center gap-2 rounded-full bg-ink px-4 text-sm font-medium text-paper transition-[background-color,transform] duration-200 ease-out hover:bg-ink-hover active:scale-[.97] motion-reduce:transition-none"
          >
            <BellIcon />
            Remind me to unlatch after
            <span className="sr-only">
              {" "}
              the {event.title}, {when}
            </span>
          </button>
        ))}
    </li>
  );
}

function DueReminders({ events, onDone }: { events: MarketEvent[]; onDone: (id: string) => void }) {
  if (!events.length) return null;
  return (
    <div role="status" className="grid gap-2 lg:col-span-2">
      {events.map((event) => (
        <div key={event.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[18px] bg-amber px-[18px] py-3.5 text-amber-ink">
          <p className="flex items-center gap-2.5 text-sm leading-snug">
            <BellIcon className="size-[18px]" />
            <span>
              The {event.title} is out ({dayFormat.format(event.at)}). If you latched for it, now is a good time to
              decide whether to unlatch.
            </span>
          </p>
          <button type="button" onClick={() => onDone(event.id)} className="h-8 rounded-full bg-amber-ink px-3.5 text-[13px] font-medium text-amber transition-[opacity,transform] duration-200 ease-out hover:opacity-90 active:scale-[.97] motion-reduce:transition-none">
            Done
          </button>
        </div>
      ))}
    </div>
  );
}

const STEPS = [
  { title: "Latch before", body: "Lock the dollar value of your SOL ahead of the announcement." },
  { title: "Ride it out", body: "If SOL swings when the news lands, your dollar value holds." },
  { title: "Unlatch after", body: "Once things settle, unlatch and your SOL moves with the market again." },
];

// latched: the viewer has a latch on, so the intro speaks to deciding when to unlatch.
export function EventShield({ latched = false }: { latched?: boolean }) {
  const now = useNow();
  const odds = useOdds();
  const reminders = useReminders();
  const events = now === null ? [] : upcomingEvents(now);
  const due = now === null ? [] : reminders.ids.flatMap((id) => {
    const event = eventById(id);
    return event && event.at <= now ? [event] : [];
  });
  const available = odds?.available ? odds : null;

  return (
    <section aria-labelledby="events-title" className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_500px] lg:gap-x-14 lg:gap-y-6">
      <DueReminders events={due} onDone={reminders.remove} />

      <div className="lg:col-start-1">
        <h2 id="events-title" className="font-display text-[32px] leading-none font-medium tracking-[-0.035em] lg:text-[44px]">
          Big moments ahead
        </h2>
        <p className="mt-3 max-w-[520px] text-base leading-relaxed text-muted">
          {latched
            ? "Your latch is on. Here is what is ahead, so you can plan when to unlatch."
            : "A few scheduled US announcements tend to move SOL fast, in either direction. Here is when the next ones land."}
        </p>
        {available?.sol && now !== null && Date.parse(available.sol.closesAt) > now && <SolOddsLine odds={available.sol} now={now} />}

        <div className="mt-6 max-w-[520px] rounded-[24px] bg-forest p-5 text-paper sm:p-[26px]">
          <div className="flex items-center gap-2.5">
            <ShieldIcon className="size-5 text-forest-soft" />
            <h3 className="font-display text-[22px] leading-tight font-medium tracking-[-0.02em]">Event shield</h3>
          </div>
          <ol className="mt-4 grid gap-3.5">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-3">
                <span className="tabular flex size-6 flex-none items-center justify-center rounded-full bg-forest-soft text-xs font-semibold text-forest">
                  {index + 1}
                </span>
                <div>
                  <div className="text-[15px] font-medium">{step.title}</div>
                  <p className="mt-0.5 text-sm leading-relaxed text-forest-soft">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-5 flex items-center gap-2 border-t border-white/15 pt-4 text-[13px] text-forest-soft">
            <ArrowIcon className="size-4" />
            Automatic unlatch coming soon. For now, set a reminder and unlatch yourself.
          </p>
        </div>
      </div>

      <div className="rounded-[24px] bg-paper p-5 shadow-card sm:rounded-[28px] sm:p-[26px] lg:col-start-2 lg:row-span-1 lg:self-start">
        {now === null ? (
          <div role="status" aria-busy="true" className="grid animate-pulse gap-5 motion-reduce:animate-none">
            {[0, 1, 2].map((row) => (
              <div key={row} className="grid gap-2 border-t border-line pt-5 first:border-t-0 first:pt-1">
                <div className="h-3 w-32 rounded-full bg-card" />
                <div className="h-6 w-56 max-w-full rounded-full bg-card" />
                <div className="h-3.5 w-full rounded-full bg-card" />
              </div>
            ))}
            <span className="sr-only">Loading the calendar</span>
          </div>
        ) : events.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">No announcements on the calendar yet. Check back soon.</p>
        ) : (
          <>
            <ul>
              {events.map((event) => (
                <EventRow
                  key={event.id}
                  event={event}
                  now={now}
                  odds={available?.events.find((o) => o.eventId === event.id)}
                  reminded={reminders.ids.includes(event.id)}
                  canRemind={reminders.ready}
                  onRemind={() => reminders.add(event.id)}
                  onForget={() => reminders.remove(event.id)}
                />
              ))}
            </ul>
            {reminders.failed && (
              <p role="alert" className="mt-3 text-sm text-amber-ink">
                This browser would not save the reminder. Private windows sometimes block it.
              </p>
            )}
            <p className="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-muted">
              Times are in your time zone. Reminders stay in this browser and show on this page.
            </p>
          </>
        )}
      </div>
    </section>
  );
}
