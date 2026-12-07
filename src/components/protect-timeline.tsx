"use client";

import { PanelHead, panel } from "./kit";
import { EVENTS, type MarketEvent } from "@/lib/events/calendar";

const DAYS = 14;
const DAY = 86_400_000;
const LEAD = 30 * 60_000;
const HOLD = 2 * 3_600_000;
const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short" });

function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function short(event: MarketEvent): string {
  return event.kind === "rates" ? "Fed" : "CPI";
}

function until(at: number, now: number): string {
  const left = at - now;
  const days = Math.floor(left / DAY);
  const hours = Math.floor((left % DAY) / 3_600_000);
  return days > 0 ? `in ${days}d ${hours}h` : `in ${Math.max(hours, 0)}h`;
}

// Two moments closer than this would print their labels over each other, so they lean apart.
const CLOSE = 2 * DAY;
const LABEL_ALIGN = {
  center: "-translate-x-1/2 justify-items-center",
  before: "-translate-x-full justify-items-end text-right",
  after: "justify-items-start",
} as const;

function labelSide(events: MarketEvent[], i: number): keyof typeof LABEL_ALIGN {
  if (i + 1 < events.length && events[i + 1].at - events[i].at < CLOSE) return "before";
  if (i > 0 && events[i].at - events[i - 1].at < CLOSE) return "after";
  return "center";
}

// The next two weeks as a strip: one column per day, a marker for now, and each big moment as a
// forest bar on its day. Scrolls sideways on phones, fills the width on desktop.
export function ProtectTimeline({ now, covered = null }: { now: number; covered?: Set<number> | null }) {
  const start = startOfDay(now);
  const end = start + DAYS * DAY;
  const events = EVENTS.filter((event) => event.at >= now && event.at < end);
  const at = (ms: number) => ((ms - start) / DAY / DAYS) * 100;
  return (
    <section className={`${panel} lift`} aria-labelledby="timeline-title">
      <PanelHead title={<span id="timeline-title">Next 14 days</span>}>
        <span className="text-[12.5px] text-muted">
          {events.length === 0
            ? "No big moments"
            : covered
              ? `${events.filter((event) => covered.has(event.at)).length} of ${events.length} moments shielded`
              : `${events.length} big moment${events.length === 1 ? "" : "s"}`}
        </span>
      </PanelHead>
      <div className="no-scrollbar -mx-[18px] overflow-x-auto px-[18px]">
        <div className="relative h-[112px] w-[700px] md:w-[868px] lg:w-full">
          <ol className="absolute inset-x-0 bottom-0 grid h-[32px] grid-cols-14" aria-label="Days">
            {Array.from({ length: DAYS }, (_, i) => {
              const day = start + i * DAY;
              const date = new Date(day);
              const weekend = date.getDay() === 0 || date.getDay() === 6;
              return (
                <li
                  key={day}
                  className={`border-l pt-2 pl-1.5 text-[11px] leading-[1.15] text-muted ${i === 0 ? "border-ink bg-linear-to-b from-ink/5 to-transparent" : "border-line"}`}
                >
                  <b className={`block text-xs font-semibold ${i === 0 ? "text-ink" : weekend ? "text-decor" : "text-ink-2"}`}>{date.getDate()}</b>
                  {i === 0 ? "Today" : weekday.format(day)}
                </li>
              );
            })}
          </ol>
          {events.map((event, i) => {
            const off = covered !== null && !covered.has(event.at);
            return (
              <div key={event.id}>
                {!off && (
                  <span
                    aria-hidden="true"
                    style={{ left: `${at(event.at - LEAD)}%`, width: `max(16px, ${(((LEAD + HOLD) / DAY / DAYS) * 100).toFixed(3)}%)`, animationDelay: `${200 + i * 80}ms` }}
                    className="absolute bottom-[32px] h-11 origin-bottom animate-grow-y rounded-t-lg rounded-b-xs bg-forest"
                  />
                )}
                <span style={{ left: `${at(event.at)}%` }} className={`absolute top-0 grid leading-[1.1] ${LABEL_ALIGN[labelSide(events, i)]}`}>
                  <b className={`text-[12.5px] ${off ? "font-medium text-muted" : "font-semibold"}`}>{short(event)}</b>
                  <small className="tabular text-[10.5px] whitespace-nowrap text-muted">{off ? "not covered" : until(event.at, now)}</small>
                  <i aria-hidden="true" className={`mt-1 w-px ${off ? "h-9 bg-decor" : "h-4 bg-forest"}`} />
                </span>
              </div>
            );
          })}
          <span
            aria-hidden="true"
            style={{ left: `${at(now)}%` }}
            className="absolute top-[38px] bottom-[32px] -ml-px w-0.5 rounded-xs bg-ink after:absolute after:-bottom-1 after:left-1/2 after:-ml-1 after:size-2 after:rounded-full after:bg-ink after:shadow-[0_0_0_3px_var(--color-paper)]"
          >
            <span className="absolute -top-5 left-1/2 -translate-x-1/2 rounded-full bg-ink px-[7px] py-0.5 text-[10.5px] leading-[1.3] font-semibold whitespace-nowrap text-white">
              Now
            </span>
          </span>
        </div>
      </div>
      <p className="sr-only">
        {events.length === 0
          ? "No big moments in the next 14 days."
          : events.map((event) => `${event.title} ${until(event.at, now)}${covered && !covered.has(event.at) ? ", not covered" : ""}.`).join(" ")}
      </p>
    </section>
  );
}
