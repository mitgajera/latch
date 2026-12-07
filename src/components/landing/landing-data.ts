import { upcomingEvents, type MarketEvent } from "@/lib/events/calendar";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const TIMELINE_DAYS = 14;

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

export function countWord(n: number): string {
  return WORDS[n] ?? String(n);
}

const dayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "America/New_York" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

// "Wed 9 Dec", on the New York calendar the announcements keep.
export function eventDay(at: number): string {
  return dayFormat.format(at).replace(",", "");
}

// "2:00pm ET".
export function eventTime(at: number): string {
  return `${timeFormat.format(at).replace(/\s/g, "").toLowerCase()} ET`;
}

export function splitLeft(at: number, now: number): { days: number; hours: number; minutes: number } {
  const left = Math.max(0, at - now);
  return { days: Math.floor(left / DAY), hours: Math.floor((left % DAY) / HOUR), minutes: Math.floor((left % HOUR) / MINUTE) };
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

// The odds as a short figure for big type: "12%", "<1%", ">99%".
export function oddsShort(percent: number): string {
  if (percent < 1) return "<1%";
  if (percent > 99) return ">99%";
  return `${Math.round(percent)}%`;
}

// A whole-dollar floor 10% under the price, for the Price Shield example.
export function exampleFloor(priceUsd: number): number {
  return Math.floor(priceUsd * 0.9);
}

export interface Timeline {
  days: number[];
  marks: { id: string; label: string; position: number }[];
}

// The next two weeks from the start of today, local time, with each Fed decision and CPI report
// placed by its position in days from the start.
export function timeline(now: number, events: readonly MarketEvent[] = upcomingEvents(now, 12)): Timeline {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const days = Array.from({ length: TIMELINE_DAYS }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i).getDate());
  const marks = events
    .map((event) => ({ id: event.id, label: event.kind === "rates" ? "Fed" : "CPI", position: (event.at - start.getTime()) / DAY }))
    .filter((mark) => mark.position >= 0 && mark.position < TIMELINE_DAYS - 0.3);
  return { days, marks };
}

// Labels for the timeline, with marks closer than `gap` days sharing one label so they never overlap.
export function timelineLabels(marks: Timeline["marks"], gap = 1.2): { id: string; text: string; position: number }[] {
  const labels: { id: string; text: string; position: number }[] = [];
  for (const mark of marks) {
    const last = labels.at(-1);
    if (last && mark.position - last.position < gap) last.text = `${last.text} · ${mark.label}`;
    else labels.push({ id: mark.id, text: mark.label, position: mark.position });
  }
  return labels;
}
