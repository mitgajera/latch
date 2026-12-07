import { describe, expect, it } from "vitest";
import type { MarketEvent } from "@/lib/events/calendar";
import { DAY, HOUR, MINUTE, countWord, eventDay, eventTime, exampleFloor, oddsShort, splitLeft, timeline, timelineLabels } from "./landing-data";

describe("landing data", () => {
  it("writes small counts as words", () => {
    expect(countWord(5)).toBe("five");
    expect(countWord(12)).toBe("12");
  });

  it("formats an announcement on the New York calendar", () => {
    const fed = Date.parse("2026-12-09T19:00:00Z");
    expect(eventDay(fed)).toBe("Wed 9 Dec");
    expect(eventTime(fed)).toBe("2:00pm ET");
  });

  it("splits the time left and never goes below zero", () => {
    expect(splitLeft(2 * DAY + 4 * HOUR + 12 * MINUTE + 30_000, 0)).toEqual({ days: 2, hours: 4, minutes: 12 });
    expect(splitLeft(0, 5 * MINUTE)).toEqual({ days: 0, hours: 0, minutes: 0 });
  });

  it("keeps the odds short at the ends", () => {
    expect(oddsShort(0.4)).toBe("<1%");
    expect(oddsShort(12.4)).toBe("12%");
    expect(oddsShort(99.6)).toBe(">99%");
  });

  it("puts the example floor 10% under the price, in whole dollars", () => {
    expect(exampleFloor(62.57)).toBe(56);
  });

  it("places events inside the next two weeks by day", () => {
    const now = new Date(2026, 11, 7, 15, 0).getTime();
    const at = (d: number, h: number) => new Date(2026, 11, d, h, 0).getTime();
    const events = [
      { id: "fed", kind: "rates", at: at(9, 12), title: "Fed" },
      { id: "cpi", kind: "inflation", at: at(15, 6), title: "CPI" },
      { id: "late", kind: "rates", at: at(28, 12), title: "Fed" },
    ] as MarketEvent[];
    const { days, marks } = timeline(now, events);
    expect(days).toHaveLength(14);
    expect(days[0]).toBe(7);
    expect(days[13]).toBe(20);
    expect(marks.map((mark) => mark.label)).toEqual(["Fed", "CPI"]);
    expect(marks[0].position).toBeCloseTo(2.5);
    expect(marks[1].position).toBeCloseTo(8.25);
  });

  it("shares one label between marks less than a day apart", () => {
    const marks = [
      { id: "a", label: "Fed", position: 2 },
      { id: "b", label: "CPI", position: 2.8 },
      { id: "c", label: "CPI", position: 9 },
    ];
    expect(timelineLabels(marks)).toEqual([
      { id: "a", text: "Fed · CPI", position: 2 },
      { id: "c", text: "CPI", position: 9 },
    ]);
  });
});
