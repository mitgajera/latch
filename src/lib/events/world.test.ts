import { describe, expect, it } from "vitest";
import { eventById } from "./calendar";
import fixture from "./world.fixture.json";
import { WORLD_AUTHORITY, decodeWorldMarket, readWorldFed, worldFillPrice, worldQuestionDay, type WorldQuote } from "./world";

// Trimmed from live World accounts and fills on 7 Dec 2026 (the 9 Dec 2026 Fed decision markets).
const NOW = Date.parse("2026-12-07T06:00:00Z");
const DECEMBER = eventById("rates-2026-12-08")!;
const QUESTION = (what: string) => `Will the FOMC ${what} on December 9, 2026?`;

describe("decodeWorldMarket", () => {
  const data = Uint8Array.from(Buffer.from(fixture.market.data, "base64"));

  it("reads the authority, both mints and whether it resolved", () => {
    expect(decodeWorldMarket(fixture.market.address, data)).toEqual({
      address: fixture.market.address,
      authority: WORLD_AUTHORITY,
      yesMint: fixture.market.yesMint,
      noMint: fixture.market.noMint,
      resolved: false,
      type: 5,
    });
  });

  it("refuses accounts of another size or kind", () => {
    expect(decodeWorldMarket("x", data.subarray(0, 300))).toBeNull();
    const other = data.slice();
    other[0] ^= 1;
    expect(decodeWorldMarket("x", other)).toBeNull();
  });
});

describe("worldFillPrice", () => {
  it("reads the YES price of real fills", () => {
    for (const fill of fixture.fills) {
      expect(worldFillPrice(fill.meta, fill.yesMint, fill.noMint)).toBeCloseTo(fill.price, 6);
    }
  });

  const YES = "yes-mint";
  const NO = "no-mint";
  const CASH = "CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH";
  const bal = (owner: string, mint: string, amount: number) => ({ owner, mint, uiTokenAmount: { uiAmountString: String(amount) } });

  it("works out YES from a buyer of NO", () => {
    const meta = { preTokenBalances: [bal("a", CASH, 100)], postTokenBalances: [bal("a", CASH, 70), bal("a", NO, 100)] };
    expect(worldFillPrice(meta, YES, NO)).toBeCloseTo(0.7, 9);
  });

  it("works out YES from a seller of YES", () => {
    const meta = { preTokenBalances: [bal("a", YES, 10)], postTokenBalances: [bal("a", YES, 0), bal("a", CASH, 4)] };
    expect(worldFillPrice(meta, YES, NO)).toBeCloseTo(0.4, 9);
  });

  it("is null for anything that is not a plain fill", () => {
    expect(worldFillPrice(null, YES, NO)).toBeNull();
    expect(worldFillPrice({}, YES, NO)).toBeNull();
    expect(worldFillPrice({ preTokenBalances: [bal("a", CASH, 5)], postTokenBalances: [bal("a", CASH, 1)] }, YES, NO)).toBeNull();
    // A price at or past the ends is not a quote.
    expect(worldFillPrice({ preTokenBalances: [bal("a", CASH, 10)], postTokenBalances: [bal("a", YES, 5)] }, YES, NO)).toBeNull();
  });
});

describe("worldQuestionDay", () => {
  it("reads the day the question names", () => {
    expect(worldQuestionDay(QUESTION("leave the federal funds target range unchanged"))).toBe("2026-12-09");
    expect(worldQuestionDay("Will it happen on March 4, 2027?")).toBe("2027-03-04");
    expect(worldQuestionDay("Will the Fed cut in 2026?")).toBeNull();
  });
});

describe("readWorldFed", () => {
  const quotes: WorldQuote[] = [
    { name: "No change (Yes)", question: QUESTION("leave the federal funds target range unchanged"), yes: 0.0229, tradedAt: NOW - 20 * 60_000 },
    { name: "25 bps increase (Yes)", question: QUESTION("raise rates by 25 bps"), yes: 0.9589, tradedAt: NOW - 4 * 3_600_000 },
    { name: "50+ bps increase (Yes)", question: QUESTION("raise rates by 50+ bps"), yes: 0.0213, tradedAt: NOW - 2 * 3_600_000 },
  ];

  it("names the outcome traders favour", () => {
    expect(readWorldFed(quotes, DECEMBER, NOW)).toEqual({
      outcome: "a 0.25 point rate rise",
      probabilityPercent: 96,
      source: "World",
      url: "https://world.xyz/",
    });
  });

  it("only counts markets on that decision day", () => {
    const later = eventById("rates-2027-01-26")!;
    expect(readWorldFed(quotes, later, NOW)).toBeNull();
  });

  it("ignores old trades and favours nothing under even odds", () => {
    const stale = quotes.map((q) => ({ ...q, tradedAt: NOW - 8 * 86_400_000 }));
    expect(readWorldFed(stale, DECEMBER, NOW)).toBeNull();
    expect(readWorldFed([{ ...quotes[1], yes: 0.45 }], DECEMBER, NOW)).toBeNull();
  });

  it("answers only for rate decisions", () => {
    expect(readWorldFed(quotes, eventById("inflation-2026-11")!, NOW)).toBeNull();
  });
});
