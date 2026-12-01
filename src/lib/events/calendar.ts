// Scheduled US economic announcements that tend to move SOL. Hardcoded from the official calendars:
// the Federal Reserve FOMC schedule (2027 dates are marked tentative by the Fed) and the BLS CPI
// release schedule. Times are the announcement itself, as UTC instants.

export type EventKind = "rates" | "inflation";

export interface MarketEvent {
  id: string;
  kind: EventKind;
  // Plain-words title for the UI.
  title: string;
  // When the announcement lands, in ms since the epoch.
  at: number;
  // One line of context in plain words.
  detail: string;
  tentative: boolean;
  // The Kalshi event that prices this announcement, if one exists.
  kalshiEvent: string;
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// Two-day Fed meetings. The rate decision is published at 2:00 PM Eastern on the second day.
// decisionUtc is that moment in UTC (19:00 in winter, 18:00 in summer).
// The past entries feed the "how SOL moved last time" view; keep about 90 days of them, the reach of
// the longest price history.
const FOMC: { first: string; decisionUtc: string; tentative: boolean }[] = [
  { first: "2026-09-15", decisionUtc: "2026-09-16T18:00:00Z", tentative: false },
  { first: "2026-10-27", decisionUtc: "2026-10-28T18:00:00Z", tentative: false },
  { first: "2026-12-08", decisionUtc: "2026-12-09T19:00:00Z", tentative: false },
  { first: "2027-01-26", decisionUtc: "2027-01-27T19:00:00Z", tentative: true },
  { first: "2027-03-16", decisionUtc: "2027-03-17T18:00:00Z", tentative: true },
  { first: "2027-04-27", decisionUtc: "2027-04-28T18:00:00Z", tentative: true },
  { first: "2027-06-08", decisionUtc: "2027-06-09T18:00:00Z", tentative: true },
  { first: "2027-07-27", decisionUtc: "2027-07-28T18:00:00Z", tentative: true },
  { first: "2027-09-14", decisionUtc: "2027-09-15T18:00:00Z", tentative: true },
  { first: "2027-10-26", decisionUtc: "2027-10-27T18:00:00Z", tentative: true },
  { first: "2027-11-16", decisionUtc: "2027-11-17T19:00:00Z", tentative: true },
];

// CPI is released at 8:30 AM Eastern (13:30 UTC in winter, 12:30 in summer). month is the month
// the report covers (1 to 12). From the BLS schedule, which BLS does not let servers fetch.
const CPI: { year: number; month: number; releaseUtc: string }[] = [
  { year: 2026, month: 8, releaseUtc: "2026-09-11T12:30:00Z" },
  { year: 2026, month: 9, releaseUtc: "2026-10-14T12:30:00Z" },
  { year: 2026, month: 10, releaseUtc: "2026-11-10T13:30:00Z" },
  { year: 2026, month: 11, releaseUtc: "2026-12-10T13:30:00Z" },
  { year: 2026, month: 12, releaseUtc: "2027-01-13T13:30:00Z" },
  { year: 2027, month: 1, releaseUtc: "2027-02-11T13:30:00Z" },
  { year: 2027, month: 2, releaseUtc: "2027-03-10T13:30:00Z" },
  { year: 2027, month: 3, releaseUtc: "2027-04-13T12:30:00Z" },
  { year: 2027, month: 4, releaseUtc: "2027-05-12T12:30:00Z" },
  { year: 2027, month: 5, releaseUtc: "2027-06-10T12:30:00Z" },
  { year: 2027, month: 6, releaseUtc: "2027-07-14T12:30:00Z" },
  { year: 2027, month: 7, releaseUtc: "2027-08-11T12:30:00Z" },
  { year: 2027, month: 8, releaseUtc: "2027-09-14T12:30:00Z" },
  { year: 2027, month: 9, releaseUtc: "2027-10-14T12:30:00Z" },
  { year: 2027, month: 10, releaseUtc: "2027-11-10T13:30:00Z" },
  { year: 2027, month: 11, releaseUtc: "2027-12-10T13:30:00Z" },
];

function yearMonthCode(year: number, month: number): string {
  return `${String(year % 100).padStart(2, "0")}${MONTHS[month - 1]}`;
}

function rateEvents(): MarketEvent[] {
  return FOMC.map(({ first, decisionUtc, tentative }) => {
    const at = Date.parse(decisionUtc);
    const [year, month] = first.split("-").map(Number);
    return {
      id: `rates-${first}`,
      kind: "rates",
      title: "US interest rate decision",
      at,
      detail: "The Federal Reserve decides whether to raise, hold or cut US interest rates.",
      tentative,
      kalshiEvent: `KXFEDDECISION-${yearMonthCode(year, month)}`,
    };
  });
}

function inflationEvents(): MarketEvent[] {
  return CPI.map(({ year, month, releaseUtc }) => ({
    id: `inflation-${year}-${String(month).padStart(2, "0")}`,
    kind: "inflation",
    title: "US inflation report",
    at: Date.parse(releaseUtc),
    detail: `How fast US prices rose in ${MONTH_NAMES[month - 1]}, from the monthly CPI report.`,
    tentative: false,
    kalshiEvent: `KXCPI-${yearMonthCode(year, month)}`,
  }));
}

export const EVENTS: readonly MarketEvent[] = [...rateEvents(), ...inflationEvents()].sort((a, b) => a.at - b.at);

// The next few announcements that have not happened yet, soonest first.
export function upcomingEvents(now: number, count = 3): MarketEvent[] {
  return EVENTS.filter((event) => event.at > now).slice(0, count);
}

// Announcements that landed at least `settledMs` ago and within the last `withinMs`, most recent first.
export function recentEvents(now: number, withinMs: number, settledMs = 0): MarketEvent[] {
  return EVENTS.filter((event) => event.at <= now - settledMs && event.at > now - withinMs).reverse();
}

export function eventById(id: string): MarketEvent | undefined {
  return EVENTS.find((event) => event.id === id);
}

// The month a CPI event covers, as a name, read from its Kalshi event. Null for other events.
export function inflationMonth(event: MarketEvent): string | null {
  if (event.kind !== "inflation") return null;
  const code = event.kalshiEvent.slice(-3);
  const index = MONTHS.indexOf(code);
  return index >= 0 ? MONTH_NAMES[index] : null;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

// "in 18 days", "in 2 days 5 hours", "in 3 hours 12 minutes", "in 4 minutes", "now".
export function countdown(at: number, now: number): string {
  const left = at - now;
  if (left <= 0) return "now";
  if (left < HOUR) return `in ${plural(Math.max(1, Math.floor(left / MINUTE)), "minute")}`;
  if (left < DAY) {
    const hours = Math.floor(left / HOUR);
    const minutes = Math.floor((left % HOUR) / MINUTE);
    return minutes ? `in ${plural(hours, "hour")} ${plural(minutes, "minute")}` : `in ${plural(hours, "hour")}`;
  }
  const days = Math.floor(left / DAY);
  if (days >= 7) return `in ${plural(days, "day")}`;
  const hours = Math.floor((left % DAY) / HOUR);
  return hours ? `in ${plural(days, "day")} ${plural(hours, "hour")}` : `in ${plural(days, "day")}`;
}
