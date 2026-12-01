import { describe, expect, it } from "vitest";
import { eventById } from "./calendar";
import { fedOutcomeWords, readPolymarketFed } from "./polymarket";

const december = eventById("rates-2026-12-08")!;

const market = (groupItemTitle: string, yes: string, extra: Record<string, unknown> = {}) => ({
  question: `Fed ${groupItemTitle} after December 2026 meeting?`,
  groupItemTitle,
  outcomes: '["Yes", "No"]',
  outcomePrices: JSON.stringify([yes, String(Math.round((1 - Number(yes)) * 1000) / 1000)]),
  active: true,
  closed: false,
  ...extra,
});

const EVENTS = [
  { title: "Bitcoin above 100k?", slug: "btc-100k", endDate: "2026-12-09T00:00:00Z", markets: [] },
  {
    title: "Fed decision in December?",
    slug: "fed-decision-in-december-2026",
    endDate: "2026-12-09T12:00:00Z",
    markets: [market("25 bps decrease", "0.04"), market("No change", "0.05"), market("25 bps increase", "0.91"), market("50+ bps increase", "0.01")],
  },
];

describe("fedOutcomeWords", () => {
  it("reads Polymarket's outcome labels in Latch's words", () => {
    expect(fedOutcomeWords("No change")).toBe("rates staying the same");
    expect(fedOutcomeWords("25 bps decrease")).toBe("a 0.25 point rate cut");
    expect(fedOutcomeWords("50+ bps decrease")).toBe("a rate cut of more than 0.25 points");
    expect(fedOutcomeWords("25 bps increase")).toBe("a 0.25 point rate rise");
    expect(fedOutcomeWords("Fed decreases interest rates by 50 bps after the meeting?")).toBe("a rate cut of more than 0.25 points");
    expect(fedOutcomeWords("Something else")).toBeNull();
  });
});

describe("readPolymarketFed", () => {
  it("finds the event for this decision and reads its favourite", () => {
    expect(readPolymarketFed(EVENTS, december)).toEqual({
      outcome: "a 0.25 point rate rise",
      probabilityPercent: 91,
      source: "Polymarket",
      url: "https://polymarket.com/event/fed-decision-in-december-2026",
    });
    expect(readPolymarketFed({ data: EVENTS }, december)!.probabilityPercent).toBe(91);
  });

  it("accepts outcome arrays as real arrays too and skips closed markets", () => {
    const events = [{ ...EVENTS[1], markets: [market("No change", "0.7", { outcomes: ["Yes", "No"], outcomePrices: ["0.7", "0.3"] }), market("25 bps increase", "0.9", { closed: true })] }];
    expect(readPolymarketFed(events, december)!.outcome).toBe("rates staying the same");
  });

  it("says nothing without a clear favourite, a matching event or sane data", () => {
    expect(readPolymarketFed([{ ...EVENTS[1], markets: [market("No change", "0.4"), market("25 bps decrease", "0.35")] }], december)).toBeNull();
    expect(readPolymarketFed([{ ...EVENTS[1], endDate: "2027-01-27T19:00:00Z" }], december)).toBeNull();
    expect(readPolymarketFed([{ ...EVENTS[1], slug: "../../evil" }], december)).toBeNull();
    expect(readPolymarketFed([{ ...EVENTS[1], markets: [market("No change", "1.7")] }], december)).toBeNull();
    expect(readPolymarketFed("nonsense", december)).toBeNull();
    expect(readPolymarketFed(EVENTS, eventById("inflation-2026-11")!)).toBeNull();
  });
});
