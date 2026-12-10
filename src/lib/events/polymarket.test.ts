import { describe, expect, it } from "vitest";
import { eventById } from "./calendar";
import { fedOutcomeWords, readPolymarketFed, readPolymarketSolLadder, solLadderSlugs } from "./polymarket";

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

describe("solLadderSlugs", () => {
  it("names New York's today and the next two days", () => {
    // 03:00 UTC on Dec 11 is still Dec 10 in New York.
    expect(solLadderSlugs(Date.parse("2026-12-11T03:00:00Z"))).toEqual([
      "solana-above-on-december-10-2026",
      "solana-above-on-december-11-2026",
      "solana-above-on-december-12-2026",
    ]);
    expect(solLadderSlugs(Date.parse("2026-12-31T18:00:00Z"), 2)).toEqual(["solana-above-on-december-31-2026", "solana-above-on-january-1-2027"]);
    // 23:30 ET the night before clocks spring forward: the 23 hour day still gets its slug.
    expect(solLadderSlugs(Date.parse("2027-03-14T04:30:00Z"), 2)).toEqual(["solana-above-on-march-13-2027", "solana-above-on-march-14-2027"]);
  });
});

describe("readPolymarketSolLadder", () => {
  const HOUR = 3_600_000;
  const NOW = Date.parse("2026-12-10T05:00:00Z");
  const sol = (strike: string, bid: unknown, ask: unknown, extra: Record<string, unknown> = {}) => ({
    question: `Will the price of Solana be above $${strike} on December 10?`,
    groupItemTitle: strike,
    bestBid: bid,
    bestAsk: ask,
    active: true,
    closed: false,
    acceptingOrders: true,
    ...extra,
  });
  const ladder = (slug: string, endDate: string, markets: unknown[], extra: Record<string, unknown> = {}) => ({ slug, endDate, closed: false, markets, ...extra });

  it("reads the soonest open ladder as the chance SOL closes below each strike", () => {
    const events = [
      ladder("solana-above-on-december-11-2026", "2026-12-11T17:00:00Z", [sol("50", 0.98, 0.99), sol("60", 0.5, 0.52)]),
      ladder("solana-above-on-december-10-2026", "2026-12-10T17:00:00Z", [
        sol("60", 0.59, 0.65),
        sol("55", 0.94, 0.977),
        sol("62.50", "0.30", "0.34"),
        // Too wide, one-sided, or not trading: left out.
        sol("40", 0.5, 0.99),
        sol("30", null, 0.032),
        sol("70", 0.01, 0.03, { acceptingOrders: false }),
        sol("75", 0.01, 0.03, { closed: true }),
        { question: "Something else?", bestBid: 0.4, bestAsk: 0.5 },
      ]),
      ladder("bitcoin-above-on-december-10-2026", "2026-12-10T17:00:00Z", [sol("50", 0.9, 0.92), sol("60", 0.5, 0.52)]),
    ];
    expect(readPolymarketSolLadder(events, NOW, 2 * HOUR)).toEqual({
      ticker: "solana-above-on-december-10-2026",
      closesAt: "2026-12-10T17:00:00.000Z",
      url: "https://polymarket.com/event/solana-above-on-december-10-2026",
      points: [
        { strikeMicroUsd: 55_000_000n, belowPercent: 4.2 },
        { strikeMicroUsd: 60_000_000n, belowPercent: 38 },
        { strikeMicroUsd: 62_500_000n, belowPercent: 68 },
      ],
    });
  });

  it("smooths quotes that would have the chance fall as the strike rises", () => {
    const events = [ladder("solana-above-on-december-10-2026", "2026-12-10T17:00:00Z", [sol("55", 0.6, 0.62), sol("60", 0.7, 0.72)])];
    expect(readPolymarketSolLadder(events, NOW, 0)?.points.map((p) => p.belowPercent)).toEqual([34, 34]);
  });

  it("rolls over when today's ladder closes too soon or has too few quotes", () => {
    const tomorrow = ladder("solana-above-on-december-11-2026", "2026-12-11T17:00:00Z", [sol("50", 0.98, 0.99), sol("60", 0.5, 0.52)]);
    const today = ladder("solana-above-on-december-10-2026", "2026-12-10T17:00:00Z", [sol("55", 0.9, 0.92), sol("60", 0.5, 0.52)]);
    expect(readPolymarketSolLadder([today, tomorrow], Date.parse("2026-12-10T16:00:00Z"), 2 * HOUR)?.ticker).toBe("solana-above-on-december-11-2026");
    const thin = ladder("solana-above-on-december-10-2026", "2026-12-10T17:00:00Z", [sol("55", 0.9, 0.92)]);
    expect(readPolymarketSolLadder([thin, tomorrow], NOW, 2 * HOUR)?.ticker).toBe("solana-above-on-december-11-2026");
  });

  it("reads anything unexpected as no ladder", () => {
    for (const bad of [null, "x", {}, [{ slug: "solana-above-on-december-10-2026" }], [ladder("solana-above-on-december-10-2026", "soon", [])]]) {
      expect(readPolymarketSolLadder(bad, NOW, 0)).toBeNull();
    }
    const closed = ladder("solana-above-on-december-10-2026", "2026-12-10T17:00:00Z", [sol("55", 0.9, 0.92), sol("60", 0.5, 0.52)], { closed: true });
    expect(readPolymarketSolLadder([closed], NOW, 0)).toBeNull();
  });
});
