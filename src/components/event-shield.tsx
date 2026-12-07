"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { EarningsGuard } from "./earnings-guard";
import { EventMoves } from "./event-moves";
import { EventNews } from "./event-news";
import { FearGauge } from "./fear-gauge";
import { ShieldBacktest } from "./shield-backtest";
import { AutoShield } from "./shield-auto";
import { AutoTrigger } from "./trigger-auto";
import { EMPTY_BRIEFING, fetchBriefing, type BriefingJson } from "@/lib/client/briefing";
import { ArrowIcon, ShieldIcon } from "./icons";
import { Title } from "./kit";
import { useShieldedMoments } from "./home-signals";
import { ProtectTimeline } from "./protect-timeline";
import { Replay } from "./replay";
import { RulesPreview } from "./rules-preview";
import { useWallet } from "./wallet";
import { ChartState } from "./state-panel";
import { usd } from "@/lib/client/format";
import { chance, fetchOdds, type OddsJson, type SolOddsJson } from "@/lib/client/odds";
import { countdown, eventById, upcomingEvents, type MarketEvent } from "@/lib/events/calendar";

const ODDS_REFRESH_MS = 60_000;
const BRIEFING_REFRESH_MS = 10 * 60_000;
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

export function useNow(): number | null {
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

function useBriefing(): BriefingJson {
  const [briefing, setBriefing] = useState<BriefingJson>(EMPTY_BRIEFING);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => fetchBriefing(controller.signal).then((next) => !controller.signal.aborted && setBriefing(next));
    load();
    const timer = setInterval(load, BRIEFING_REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);
  return briefing;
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
    <div className="rounded-2xl bg-sky px-3.5 py-3 text-sky-ink">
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

type Reminder = {
  reminded: boolean;
  canRemind: boolean;
  onRemind: () => void;
  onForget: () => void;
};

const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// The time left as two big parts: "8 days 7 hours", "5 hours 12 minutes" or "9 minutes".
function countdownParts(at: number, now: number): { value: number; unit: string }[] {
  const left = Math.max(0, at - now);
  const part = (value: number, unit: string) => ({ value, unit: value === 1 ? unit : `${unit}s` });
  if (left >= DAY) return [part(Math.floor(left / DAY), "day"), part(Math.floor((left % DAY) / HOUR), "hour")];
  if (left >= HOUR) return [part(Math.floor(left / HOUR), "hour"), part(Math.floor((left % HOUR) / MINUTE), "minute")];
  return [part(Math.max(1, Math.floor(left / MINUTE)), "minute")];
}

function KindIcon({ event, className = "size-4" }: { event: MarketEvent; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`flex-none ${className}`}>
      {event.kind === "rates" ? (
        <path d="M4 10h16M5 10V19M9.5 10V19M14.5 10V19M19 10V19M3.5 19.5h17M12 3.5l8 4.5H4l8-4.5z" />
      ) : (
        <path d="M4 18l5-5 3.5 3.5L20 9M15 9h5v5" />
      )}
    </svg>
  );
}

// Setting or removing a reminder swaps one control for another. Focus follows to the new one so a
// keyboard user is not dropped back at the top of the page.
function useReminderFocus(reminded: boolean) {
  const toggledRef = useRef(false);
  const removeButtonRef = useRef<HTMLButtonElement>(null);
  const remindButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!toggledRef.current) return;
    toggledRef.current = false;
    (reminded ? removeButtonRef : remindButtonRef).current?.focus();
  }, [reminded]);
  return { toggledRef, removeButtonRef, remindButtonRef };
}

function ReminderControl({ event, when, reminder }: { event: MarketEvent; when: string; reminder: Reminder }) {
  const { toggledRef, removeButtonRef, remindButtonRef } = useReminderFocus(reminder.reminded);
  if (!reminder.canRemind) return null;
  const label = (
    <span className="sr-only">
      {" "}
      {reminder.reminded ? "for the" : "the"} {event.title}, {when}
    </span>
  );
  return reminder.reminded ? (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-[14px] bg-mint px-3.5 py-2.5 text-sm text-mint-ink">
      <span className="flex items-center gap-2 font-medium">
        <CheckIcon />
        We will remind you here to unlatch after this.
      </span>
      <button
        ref={removeButtonRef}
        type="button"
        onClick={() => {
          toggledRef.current = true;
          reminder.onForget();
        }}
        className="text-[13px] underline decoration-mint-ink/40 underline-offset-2 transition-colors hover:decoration-mint-ink"
      >
        Remove reminder
        {label}
      </button>
    </div>
  ) : (
    <button
      ref={remindButtonRef}
      type="button"
      onClick={() => {
        toggledRef.current = true;
        reminder.onRemind();
      }}
      className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-4 text-sm font-medium text-paper transition-[background-color,transform] duration-200 ease-out hover:bg-ink-hover active:scale-[.97] motion-reduce:transition-none"
    >
      <BellIcon />
      Remind me to unlatch after
      {label}
    </button>
  );
}

// Odds on one announcement from any prediction market, each line naming and linking its source.
type SourcedOdds = { source: string; outcome: string; probabilityPercent: number; url: string };

const sourceLinkClass = "font-medium underline decoration-line underline-offset-2 hover:decoration-ink";

function SourceLink({ odds }: { odds: SourcedOdds }) {
  return (
    <a href={odds.url} target="_blank" rel="noopener noreferrer" className={sourceLinkClass}>
      {odds.source}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function OddsNote({ odds }: { odds: SourcedOdds[] }) {
  return (
    <div className="rounded-[14px] bg-card px-3.5 py-2.5">
      <ul className="grid gap-1">
        {odds.map((entry) => (
          <li key={entry.source} className="text-sm leading-snug text-ink">
            <SourceLink odds={entry} /> traders put <span className="tabular font-semibold">{chance(entry.probabilityPercent)}</span> on{" "}
            {entry.outcome}.
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-muted">Market odds, not advice.</p>
    </div>
  );
}

function whenText(event: MarketEvent): string {
  return `${dayFormat.format(event.at)}, ${timeFormat.format(event.at)}`;
}

// The next announcement, large: what it is, how long until it lands, the market's odds, a reminder.
function NextUp({ event, now, odds, reminder }: { event: MarketEvent; now: number; odds: SourcedOdds[]; reminder: Reminder }) {
  const when = whenText(event);
  return (
    <article aria-labelledby={`event-${event.id}`} className="lift rounded-[20px] bg-paper p-[18px] shadow-panel md:p-[22px]">
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-forest px-2.5 text-xs font-semibold text-mint">
          <KindIcon event={event} className="size-3.5" />
          Next up
        </span>
        <time dateTime={new Date(event.at).toISOString()} className="tabular text-[13px] text-muted">
          {when}
        </time>
      </div>
      <h3 id={`event-${event.id}`} className="mt-3.5 font-display text-[24px] leading-tight font-medium tracking-[-0.025em] lg:text-[28px]">
        {event.title}
      </h3>
      <p className="mt-1.5 max-w-[460px] text-sm leading-relaxed text-muted">
        {event.detail}
        {event.tentative ? " The Fed lists this date as tentative." : ""}
      </p>
      <p className="tabular mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1" aria-label={countdown(event.at, now)}>
        {countdownParts(event.at, now).map((part) => (
          <span key={part.unit} className="flex items-baseline gap-1.5">
            <span className="font-display text-[44px] leading-none font-medium tracking-[-0.04em] lg:text-[52px]">{part.value}</span>
            <span className="text-sm text-muted">{part.unit}</span>
          </span>
        ))}
      </p>
      {odds.length > 0 && (
        <div className="mt-5">
          <OddsNote odds={odds} />
        </div>
      )}
      <div className="mt-4">
        <ReminderControl event={event} when={when} reminder={reminder} />
      </div>
    </article>
  );
}

// The ones after that, one line each.
function LaterRow({ event, now, odds, reminder }: { event: MarketEvent; now: number; odds: SourcedOdds[]; reminder: Reminder }) {
  const when = whenText(event);
  const { toggledRef, removeButtonRef, remindButtonRef } = useReminderFocus(reminder.reminded);
  const titleId = `event-${event.id}`;
  return (
    <li aria-labelledby={titleId} className="flex items-center gap-3.5 border-t border-line py-3.5 first:border-t-0 first:pt-1 last:pb-1">
      <span className="flex size-9 flex-none items-center justify-center rounded-xl bg-card text-ink-2">
        <KindIcon event={event} className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <h4 id={titleId} className="text-[15px] font-medium">
          {event.title}
        </h4>
        <p className="tabular mt-0.5 text-[13px] text-muted">
          <time dateTime={new Date(event.at).toISOString()}>{when}</time>
          <span aria-hidden="true"> · </span>
          {countdown(event.at, now)}
        </p>
        {odds.map((entry) => (
          <p key={entry.source} className="mt-1 text-[13px] text-muted">
            <SourceLink odds={entry} />: <span className="tabular font-medium text-ink">{chance(entry.probabilityPercent)}</span> on {entry.outcome}.
          </p>
        ))}
      </div>
      {reminder.canRemind &&
        (reminder.reminded ? (
          <button
            ref={removeButtonRef}
            type="button"
            onClick={() => {
              toggledRef.current = true;
              reminder.onForget();
            }}
            className="flex size-10 flex-none items-center justify-center rounded-full bg-mint text-mint-ink transition-transform duration-200 ease-out active:scale-95 motion-reduce:transition-none"
          >
            <CheckIcon />
            <span className="sr-only">
              Reminder set. Remove the reminder for the {event.title}, {when}
            </span>
          </button>
        ) : (
          <button
            ref={remindButtonRef}
            type="button"
            onClick={() => {
              toggledRef.current = true;
              reminder.onRemind();
            }}
            className="flex size-10 flex-none items-center justify-center rounded-full bg-card text-ink transition-[background-color,transform] duration-200 ease-out hover:bg-line active:scale-95 motion-reduce:transition-none"
          >
            <BellIcon />
            <span className="sr-only">
              Remind me to unlatch after the {event.title}, {when}
            </span>
          </button>
        ))}
    </li>
  );
}

function DueReminders({ events, onDone }: { events: MarketEvent[]; onDone: (id: string) => void }) {
  if (!events.length) return null;
  return (
    <div role="status" className="grid gap-2">
      {events.map((event) => (
        <div key={event.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-amber px-3.5 py-3 text-amber-ink">
          <p className="flex items-center gap-2.5 text-sm leading-snug">
            <BellIcon className="size-[18px]" />
            <span>
              The {event.title} is out ({dayFormat.format(event.at)}). If you latched for it, now is a good time to
              decide whether to unlatch.
            </span>
          </p>
          <button type="button" onClick={() => onDone(event.id)} className="h-10 rounded-full bg-amber-ink px-4 text-[13px] font-medium text-amber transition-[opacity,transform] duration-200 ease-out hover:opacity-90 active:scale-[.97] motion-reduce:transition-none">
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

function ShieldBand() {
  return (
    <div className="forest-card rounded-[24px] p-5 text-paper shadow-held md:p-[26px] lg:px-9 lg:py-8">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,240px)_1fr] lg:gap-12">
        <div>
          <div className="flex items-center gap-2.5">
            <ShieldIcon className="size-5 text-forest-soft" />
            <h3 className="font-display text-[19px] leading-tight font-medium tracking-[-0.015em]">Event Shield</h3>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-forest-soft">A simple way to sit out a big announcement without selling.</p>
        </div>
        <ol className="grid gap-4 sm:grid-cols-3 sm:gap-6">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-3 sm:block">
              <span className="tabular flex size-6 flex-none items-center justify-center rounded-full bg-forest-soft text-xs font-semibold text-forest">
                {index + 1}
              </span>
              <div className="sm:mt-3">
                <div className="text-[15px] font-medium">{step.title}</div>
                <p className="mt-0.5 text-sm leading-relaxed text-forest-soft">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <p className="mt-6 flex items-center gap-2 border-t border-white/15 pt-4 text-[13px] text-forest-soft">
        <ArrowIcon className="size-4" />
        Shield me automatically does all three for you on a Latch wallet, even while you sleep.
      </p>
    </div>
  );
}

// latched: the viewer has a latch on, so the intro speaks to deciding when to unlatch.
export function EventShield({ latched = false }: { latched?: boolean }) {
  const shielded = useShieldedMoments();
  const wallet = useWallet();
  const now = useNow();
  const odds = useOdds();
  const reminders = useReminders();
  const [next, ...later] = now === null ? [] : upcomingEvents(now, 4);
  const due = now === null ? [] : reminders.ids.flatMap((id) => {
    const event = eventById(id);
    return event && event.at <= now ? [event] : [];
  });
  const briefing = useBriefing();
  const available = odds?.available ? odds : null;
  const oddsFor = (event: MarketEvent): SourcedOdds[] => [
    ...(available?.events.filter((o) => o.eventId === event.id) ?? []),
    ...briefing.polymarket.filter((o) => o.eventId === event.id),
    ...briefing.world.filter((o) => o.eventId === event.id),
  ];
  const reminderFor = (event: MarketEvent): Reminder => ({
    reminded: reminders.ids.includes(event.id),
    canRemind: reminders.ready,
    onRemind: () => reminders.add(event.id),
    onForget: () => reminders.remove(event.id),
  });

  return (
    <section aria-labelledby="events-title" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3.5 lg:gap-5">
      <DueReminders events={due} onDone={reminders.remove} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-end lg:gap-x-5">
        <Title id="events-title" lead="Latch watches the calendar.">
          You set the rules once.
        </Title>
        {available?.sol && now !== null && Date.parse(available.sol.closesAt) > now && <SolOddsLine odds={available.sol} now={now} />}
      </div>

      {now !== null && <ProtectTimeline now={now} covered={shielded} />}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start lg:gap-5">
        <div className="stagger grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3.5">
          {wallet.address ? (
            <>
              <AutoShield />
              <AutoTrigger />
              <EarningsGuard />
            </>
          ) : (
            <RulesPreview />
          )}
        </div>
        <div className="stagger grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3.5">
          <FearGauge now={now} />
          <ShieldBacktest />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:mt-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start lg:gap-5">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3.5">
          <div>
            <h2 className="font-display text-[24px] leading-tight font-medium tracking-[-0.025em] lg:text-[30px]">Big moments ahead</h2>
            <p className="mt-1.5 max-w-[520px] text-sm leading-relaxed text-muted">
              {latched
                ? "Your latch is on. Here is what is ahead, so you can plan when to unlatch."
                : "A few scheduled US announcements tend to move SOL fast, in either direction. Here is when the next ones land and what markets expect."}
            </p>
          </div>
          {now === null ? (
            <ChartState kind="loading" className="h-[320px]">
              Loading the calendar
            </ChartState>
          ) : !next ? (
            <p className="rounded-[20px] bg-paper px-6 py-10 text-center text-sm text-muted shadow-panel">
              No announcements on the calendar yet. Check back soon.
            </p>
          ) : (
            <>
              <NextUp event={next} now={now} odds={oddsFor(next)} reminder={reminderFor(next)} />
              {later.length > 0 && (
                <div className="rounded-[20px] bg-paper px-[18px] pt-4 pb-3 shadow-panel md:px-[22px]">
                  <h3 className="text-[13px] font-semibold text-muted">After that</h3>
                  <ul className="mt-2">
                    {later.map((event) => (
                      <LaterRow key={event.id} event={event} now={now} odds={oddsFor(event)} reminder={reminderFor(event)} />
                    ))}
                  </ul>
                </div>
              )}
              {reminders.failed && (
                <p role="alert" className="text-sm text-amber-ink">
                  This browser would not save the reminder. Private windows sometimes block it.
                </p>
              )}
              <p className="text-xs leading-relaxed text-muted">
                Times are in your time zone. Reminders stay in this browser and show on this page.
              </p>
            </>
          )}
        </div>
        <div className="grid content-start gap-3.5 lg:pt-[72px]">
          <EventMoves now={now} briefing={briefing} />
        </div>
      </div>

      <div className="mt-4 lg:mt-6">
        <Replay />
      </div>

      <EventNews headlines={briefing.headlines} now={now} />

      <ShieldBand />
    </section>
  );
}
