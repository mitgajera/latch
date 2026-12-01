import { describe, expect, it } from "vitest";
import { countdown, EVENTS, eventById, inflationMonth, recentEvents, upcomingEvents } from "./calendar";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("EVENTS", () => {
  it("lists every Fed decision and CPI release in time order", () => {
    expect(EVENTS.filter((e) => e.kind === "rates")).toHaveLength(11);
    expect(EVENTS.filter((e) => e.kind === "inflation")).toHaveLength(16);
    for (let i = 1; i < EVENTS.length; i++) expect(EVENTS[i].at).toBeGreaterThan(EVENTS[i - 1].at);
    expect(new Set(EVENTS.map((e) => e.id)).size).toBe(EVENTS.length);
  });

  it("puts each Fed decision at 2:00 PM Eastern on the second meeting day", () => {
    const december = eventById("rates-2026-12-08")!;
    expect(new Date(december.at).toISOString()).toBe("2026-12-09T19:00:00.000Z");
    expect(december.tentative).toBe(false);
    expect(december.kalshiEvent).toBe("KXFEDDECISION-26DEC");
    // After US clocks move forward on 14 Mar 2027, 2:00 PM Eastern is 18:00 UTC.
    const march = eventById("rates-2027-03-16")!;
    expect(new Date(march.at).toISOString()).toBe("2027-03-17T18:00:00.000Z");
    expect(march.tentative).toBe(true);
  });

  it("puts each CPI release at 8:30 AM Eastern and names the month it covers", () => {
    const november = eventById("inflation-2026-11")!;
    expect(new Date(november.at).toISOString()).toBe("2026-12-10T13:30:00.000Z");
    expect(november.kalshiEvent).toBe("KXCPI-26NOV");
    expect(inflationMonth(november)).toBe("November");
    expect(inflationMonth(eventById("inflation-2026-12")!)).toBe("December");
    // After US clocks move forward, 8:30 AM Eastern is 12:30 UTC.
    expect(new Date(eventById("inflation-2027-03")!.at).toISOString()).toBe("2027-04-13T12:30:00.000Z");
    expect(eventById("inflation-2027-03")!.kalshiEvent).toBe("KXCPI-27MAR");
    expect(inflationMonth(eventById("rates-2026-12-08")!)).toBeNull();
  });
});

describe("upcomingEvents", () => {
  it("returns the next three announcements with plain titles", () => {
    const next = upcomingEvents(Date.parse("2026-11-20T08:00:00Z"));
    expect(next.map((e) => e.id)).toEqual(["rates-2026-12-08", "inflation-2026-11", "inflation-2026-12"]);
    expect(next.map((e) => e.title)).toEqual(["US interest rate decision", "US inflation report", "US inflation report"]);
  });

  it("drops an announcement once it has happened", () => {
    const at = eventById("rates-2026-12-08")!.at;
    expect(upcomingEvents(at - 1, 1)[0].id).toBe("rates-2026-12-08");
    expect(upcomingEvents(at, 1)[0].id).toBe("inflation-2026-11");
  });

  it("returns fewer, then none, at the end of the calendar", () => {
    expect(upcomingEvents(Date.parse("2027-11-15T00:00:00Z")).map((e) => e.id)).toEqual(["rates-2027-11-16", "inflation-2027-11"]);
    expect(upcomingEvents(Date.parse("2028-01-01T00:00:00Z"))).toEqual([]);
  });
});

describe("recentEvents", () => {
  const NOW = Date.parse("2026-12-01T12:00:00Z");

  it("lists the last 90 days of announcements, most recent first", () => {
    expect(recentEvents(NOW, 90 * DAY).map((e) => e.id)).toEqual([
      "inflation-2026-10",
      "rates-2026-10-27",
      "inflation-2026-09",
      "rates-2026-09-15",
      "inflation-2026-08",
    ]);
  });

  it("puts past releases at their Eastern times, summer and winter", () => {
    expect(new Date(eventById("rates-2026-10-27")!.at).toISOString()).toBe("2026-10-28T18:00:00.000Z");
    expect(new Date(eventById("inflation-2026-10")!.at).toISOString()).toBe("2026-11-10T13:30:00.000Z");
  });

  it("leaves out announcements too recent to have settled and ones past the window", () => {
    const at = eventById("inflation-2026-10")!.at;
    expect(recentEvents(at + HOUR, 90 * DAY, DAY)[0].id).toBe("rates-2026-10-27");
    expect(recentEvents(at + DAY, 90 * DAY, DAY)[0].id).toBe("inflation-2026-10");
    expect(recentEvents(NOW, 35 * DAY).map((e) => e.id)).toEqual(["inflation-2026-10", "rates-2026-10-27"]);
    expect(recentEvents(NOW, 30 * DAY).map((e) => e.id)).toEqual(["inflation-2026-10"]);
  });
});

describe("countdown", () => {
  const now = Date.parse("2026-11-20T08:00:00Z");

  it("reads in days for a week or more", () => {
    expect(countdown(now + 18 * DAY + 5 * HOUR, now)).toBe("in 18 days");
    expect(countdown(now + 7 * DAY, now)).toBe("in 7 days");
  });

  it("adds hours within a week and minutes within a day", () => {
    expect(countdown(now + 2 * DAY + 5 * HOUR, now)).toBe("in 2 days 5 hours");
    expect(countdown(now + DAY, now)).toBe("in 1 day");
    expect(countdown(now + 3 * HOUR + 12 * MINUTE, now)).toBe("in 3 hours 12 minutes");
    expect(countdown(now + HOUR, now)).toBe("in 1 hour");
  });

  it("reads in minutes within the hour and never shows zero", () => {
    expect(countdown(now + 4 * MINUTE + 30_000, now)).toBe("in 4 minutes");
    expect(countdown(now + 10_000, now)).toBe("in 1 minute");
    expect(countdown(now, now)).toBe("now");
  });
});
