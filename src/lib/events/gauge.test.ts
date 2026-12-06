import { describe, expect, it } from "vitest";
import { chanceText, closeDayText, gaugeEventTickers, gaugeHeadline, nonIncreasing, readLadder, strikeText, type GaugePoint } from "./gauge";

// Shaped like Kalshi's live KXSOLD answers on 6 Dec 2026.
const NOW = Date.parse("2026-12-06T16:11:00Z");
const CLOSE = "2026-12-06T22:00:00Z";

function market(strike: number, bid: string, ask: string, extra: Record<string, unknown> = {}) {
  return {
    ticker: `KXSOLD-26DEC0617-T${strike}`,
    event_ticker: "KXSOLD-26DEC0617",
    status: "active",
    strike_type: "greater",
    floor_strike: strike,
    yes_bid_dollars: bid,
    yes_ask_dollars: ask,
    close_time: CLOSE,
    ...extra,
  };
}

const LADDER = {
  markets: [
    market(55.9999, "0.9800", "1.0000"),
    market(56.9999, "0.9000", "0.9900"),
    market(57.9999, "0.9000", "1.0000"),
    market(58.9999, "0.8700", "0.9800"),
    market(59.9999, "0.8700", "0.9100"),
    market(60.9999, "0.7400", "0.7800"),
    market(61.9999, "0.5200", "0.5300"),
    market(62.9999, "0.2700", "0.3000"),
    market(63.9999, "0.0900", "0.1000"),
    market(64.9999, "0.0000", "0.0800"),
  ],
};

const usd = (dollars: number) => BigInt(Math.round(dollars * 100)) * 10_000n;

describe("nonIncreasing", () => {
  it("leaves a curve that already falls alone", () => {
    expect(nonIncreasing([90, 80, 80, 10])).toEqual([90, 80, 80, 10]);
  });

  it("pools a strike that is quoted above the one before it", () => {
    expect(nonIncreasing([90, 70, 80, 10])).toEqual([90, 75, 75, 10]);
  });

  it("pools back through earlier strikes when the average still rises", () => {
    expect(nonIncreasing([50, 40, 30, 90])).toEqual([52.5, 52.5, 52.5, 52.5]);
  });

  it("handles empty and single inputs", () => {
    expect(nonIncreasing([])).toEqual([]);
    expect(nonIncreasing([42])).toEqual([42]);
  });
});

describe("readLadder", () => {
  it("reads every two-sided strike as the chance of closing below it", () => {
    const ladder = readLadder(LADDER, NOW)!;
    expect(ladder.ticker).toBe("KXSOLD-26DEC0617");
    expect(ladder.closesAt).toBe(CLOSE);
    expect(ladder.url).toBe("https://kalshi.com/markets/kxsold/kxsold-26dec0617");
    expect(ladder.points).toEqual([
      { strikeMicroUsd: usd(57), belowPercent: 5.5 },
      { strikeMicroUsd: usd(59), belowPercent: 7.5 },
      { strikeMicroUsd: usd(60), belowPercent: 11 },
      { strikeMicroUsd: usd(61), belowPercent: 24 },
      { strikeMicroUsd: usd(62), belowPercent: 47.5 },
      { strikeMicroUsd: usd(63), belowPercent: 71.5 },
      { strikeMicroUsd: usd(64), belowPercent: 90.5 },
    ]);
  });

  it("drops strikes with no two-sided quote", () => {
    const strikes = readLadder(LADDER, NOW)!.points.map((p) => p.strikeMicroUsd);
    // $56 has no seller under $1, $58 has none either, $65 has no buyer.
    expect(strikes).not.toContain(usd(56));
    expect(strikes).not.toContain(usd(58));
    expect(strikes).not.toContain(usd(65));
  });

  it("smooths a noisy quote so the chance below never falls as the strike rises", () => {
    const noisy = { markets: [market(59.9999, "0.8000", "0.8200"), market(60.9999, "0.8400", "0.8600"), market(61.9999, "0.5000", "0.5200")] };
    const points = readLadder(noisy, NOW)!.points;
    expect(points.map((p) => p.belowPercent)).toEqual([17, 17, 49]);
    for (let i = 1; i < points.length; i++) expect(points[i].belowPercent).toBeGreaterThanOrEqual(points[i - 1].belowPercent);
  });

  it("sorts strikes however Kalshi orders them and averages a repeated one", () => {
    const shuffled = { markets: [market(62.9999, "0.2700", "0.3000"), market(60.9999, "0.7400", "0.7800"), market(60.9999, "0.7000", "0.7400")] };
    expect(readLadder(shuffled, NOW)!.points).toEqual([
      { strikeMicroUsd: usd(61), belowPercent: 26 },
      { strikeMicroUsd: usd(63), belowPercent: 71.5 },
    ]);
  });

  it("skips closed, other-type and malformed markets and ones from another close", () => {
    const mixed = {
      markets: [
        market(59.9999, "0.8700", "0.9100"),
        market(60.9999, "0.7400", "0.7800", { status: "closed" }),
        market(61.9999, "0.5200", "0.5300", { strike_type: "between" }),
        market(62.9999, "0.2700", "0.3000", { close_time: "2026-12-07T22:00:00Z" }),
        market(Number.NaN, "0.5000", "0.5100"),
        market(63.9999, "0.0900", "0.1000"),
        "not a market",
      ],
    };
    expect(readLadder(mixed, NOW)!.points.map((p) => p.strikeMicroUsd)).toEqual([usd(60), usd(64)]);
  });

  it("answers null for an empty ladder, a single strike, a closed event or junk", () => {
    expect(readLadder({ markets: [] }, NOW)).toBeNull();
    expect(readLadder({ markets: [market(61.9999, "0.5200", "0.5300")] }, NOW)).toBeNull();
    expect(readLadder(LADDER, Date.parse(CLOSE))).toBeNull();
    expect(readLadder(null, NOW)).toBeNull();
    expect(readLadder({ markets: "nope" }, NOW)).toBeNull();
  });
});

describe("gaugeEventTickers", () => {
  const events = {
    events: [
      { event_ticker: "KXSOLD-26DEC0617", strike_date: "2026-12-06T22:00:00Z" },
      { event_ticker: "KXSOLD-26DEC0612", strike_date: "2026-12-06T17:00:00Z" },
      { event_ticker: "KXSOLD-26DEC1117", strike_date: "2026-12-11T22:00:00Z" },
    ],
  };

  it("skips an event closing within two hours, soonest first", () => {
    expect(gaugeEventTickers(events, NOW)).toEqual(["KXSOLD-26DEC0617", "KXSOLD-26DEC1117"]);
  });

  it("rolls over to the next event once today's is under two hours from its close", () => {
    expect(gaugeEventTickers(events, Date.parse("2026-12-06T20:30:00Z"))).toEqual(["KXSOLD-26DEC1117"]);
    expect(gaugeEventTickers(events, Date.parse("2026-12-06T20:00:00Z"))).toEqual(["KXSOLD-26DEC0617", "KXSOLD-26DEC1117"]);
  });

  it("answers no events for junk", () => {
    expect(gaugeEventTickers(undefined, NOW)).toEqual([]);
  });
});

describe("gaugeHeadline", () => {
  const points = readLadder(LADDER, NOW)!.points;

  it("names a real fall under the price, then the deepest strike quoted", () => {
    expect(gaugeHeadline(points, usd(62.1), "today")).toBe("Traders see a 24% chance SOL closes below $61 today, 6% below $57.");
  });

  it("uses an before numbers said with a vowel", () => {
    const p: GaugePoint[] = [
      { strikeMicroUsd: usd(50), belowPercent: 3 },
      { strikeMicroUsd: usd(55), belowPercent: 11 },
    ];
    expect(gaugeHeadline(p, usd(60), "today")).toBe("Traders see an 11% chance SOL closes below $55 today, 3% below $50.");
  });

  it("falls back to the lowest strike when every strike under the price is likely", () => {
    const p: GaugePoint[] = [
      { strikeMicroUsd: usd(60), belowPercent: 40 },
      { strikeMicroUsd: usd(61), belowPercent: 45 },
    ];
    expect(gaugeHeadline(p, usd(62), "tomorrow")).toBe("Traders see a 40% chance SOL closes below $60 tomorrow.");
  });

  it("leaves out a second strike that rounds to the same chance", () => {
    const p: GaugePoint[] = [
      { strikeMicroUsd: usd(50), belowPercent: 0.2 },
      { strikeMicroUsd: usd(55), belowPercent: 0.6 },
    ];
    expect(gaugeHeadline(p, usd(60), "today")).toBe("Traders see less than a 1% chance SOL closes below $55 today.");
  });

  it("names the strike nearest even without a price or with none under it", () => {
    expect(gaugeHeadline(points, null, "today")).toBe("Traders see a 48% chance SOL closes below $62 today.");
    expect(gaugeHeadline(points, usd(50), "on Dec 11")).toBe("Traders see a 48% chance SOL closes below $62 on Dec 11.");
  });

  it("answers null for an empty ladder", () => {
    expect(gaugeHeadline([], usd(60), "today")).toBeNull();
  });
});

describe("formatting", () => {
  it("writes strikes in whole dollars unless they have cents", () => {
    expect(strikeText(usd(55))).toBe("$55");
    expect(strikeText(usd(55.5))).toBe("$55.50");
    expect(strikeText(usd(1250))).toBe("$1,250");
  });

  it("spells out the ends of the chance scale", () => {
    expect(chanceText(0.4)).toBe("less than 1%");
    expect(chanceText(12.5)).toBe("13%");
    expect(chanceText(99.6)).toBe("more than 99%");
  });

  it("says today, tomorrow or the date by New York's calendar", () => {
    expect(closeDayText(CLOSE, NOW)).toBe("today");
    // 11pm in New York on Dec 6 is already Dec 7 in UTC.
    expect(closeDayText("2026-12-07T22:00:00Z", Date.parse("2026-12-07T04:00:00Z"))).toBe("tomorrow");
    expect(closeDayText("2026-12-11T22:00:00Z", NOW)).toBe("on Dec 11");
  });
});
