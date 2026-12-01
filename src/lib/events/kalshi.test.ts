import { describe, expect, it } from "vitest";
import { dollarsToBps, pickSolMarket, quoteOf, readCpi, readCpiResult, readFedDecision, readFedResult, solEventTickers } from "./kalshi";

// Trimmed from live Kalshi answers on 20 Nov 2026.
const NOW = Date.parse("2026-11-20T08:29:00Z");

const SOL_EVENTS = {
  cursor: "",
  events: [
    { event_ticker: "KXSOLD-26NOV2017", title: "SOL price on Nov 20, 2026 at 5pm EST?", strike_date: "2026-11-20T22:00:00Z" },
    { event_ticker: "KXSOLD-26NOV2004", title: "SOL price on Nov 20, 2026 at 4am EST?", strike_date: "2026-11-20T09:00:00Z" },
  ],
};

function solMarket(strike: number, bid: string, ask: string, extra: Record<string, unknown> = {}) {
  return {
    ticker: `KXSOLD-26NOV2017-T${strike}`,
    event_ticker: "KXSOLD-26NOV2017",
    status: "active",
    strike_type: "greater",
    floor_strike: strike,
    yes_bid_dollars: bid,
    yes_ask_dollars: ask,
    close_time: "2026-11-20T22:00:00Z",
    yes_sub_title: `$${Math.round(strike)} or above`,
    ...extra,
  };
}

const SOL_MARKETS = {
  cursor: "",
  markets: [
    solMarket(68.9999, "0.9100", "0.9600"),
    solMarket(70.9999, "0.7600", "0.8100"),
    solMarket(71.9999, "0.5900", "0.6400"),
    solMarket(72.9999, "0.4100", "0.4500"),
    solMarket(73.9999, "0.2300", "0.2800"),
    solMarket(74.9999, "0.1100", "0.1500"),
    solMarket(99.9999, "0.0000", "0.0100"),
  ],
};

const USD = 1_000_000n;

describe("dollarsToBps", () => {
  it("reads Kalshi dollar strings", () => {
    expect(dollarsToBps("0.4100")).toBe(4100);
    expect(dollarsToBps("1.0000")).toBe(10_000);
    expect(dollarsToBps("0")).toBe(0);
  });

  it("rejects anything that is not a price from $0 to $1", () => {
    for (const bad of ["", "abc", "-0.10", "1.5", "0.1.2", 0.41, null, undefined]) expect(dollarsToBps(bad)).toBeNull();
  });
});

describe("quoteOf", () => {
  it("takes the middle of the yes bid and ask", () => {
    expect(quoteOf({ yes_bid_dollars: "0.4100", yes_ask_dollars: "0.4500" })).toEqual({ bidBps: 4100, askBps: 4500, midBps: 4300 });
  });

  it("ignores empty, crossed and very wide books", () => {
    expect(quoteOf({ yes_bid_dollars: "0.0000", yes_ask_dollars: "0.0100" })).toBeNull();
    expect(quoteOf({ yes_bid_dollars: "0.9900", yes_ask_dollars: "1.0000" })).toBeNull();
    expect(quoteOf({ yes_bid_dollars: "0.5000", yes_ask_dollars: "0.4000" })).toBeNull();
    expect(quoteOf({ yes_bid_dollars: "0.2000", yes_ask_dollars: "0.6000" })).toBeNull();
    expect(quoteOf({})).toBeNull();
  });
});

describe("solEventTickers", () => {
  it("orders open events soonest first and skips one about to close", () => {
    expect(solEventTickers(SOL_EVENTS, Date.parse("2026-11-20T08:00:00Z"))).toEqual(["KXSOLD-26NOV2004", "KXSOLD-26NOV2017"]);
    // The 4am event closes in 31 minutes, then 29.
    expect(solEventTickers(SOL_EVENTS, NOW)).toEqual(["KXSOLD-26NOV2004", "KXSOLD-26NOV2017"]);
    expect(solEventTickers(SOL_EVENTS, NOW + 2 * 60_000)).toEqual(["KXSOLD-26NOV2017"]);
  });

  it("returns nothing for an unexpected answer", () => {
    expect(solEventTickers(null, NOW)).toEqual([]);
    expect(solEventTickers({ events: "nope" }, NOW)).toEqual([]);
    expect(solEventTickers({ events: [{ event_ticker: 5 }, { strike_date: "2026-11-21T00:00:00Z" }] }, NOW)).toEqual([]);
  });
});

describe("pickSolMarket", () => {
  it("picks the strike nearest the current price", () => {
    const odds = pickSolMarket(SOL_MARKETS, 72_840_000n, NOW)!;
    expect(odds.strikeMicroUsd).toBe(73n * USD);
    expect(odds.probabilityPercent).toBe(43);
    expect(odds.ticker).toBe("KXSOLD-26NOV2017-T72.9999");
    expect(odds.closesAt).toBe("2026-11-20T22:00:00Z");
    expect(odds.source).toBe("Kalshi");
    expect(odds.url).toBe("https://kalshi.com/markets/kxsold/kxsold-26nov2017");
  });

  it("follows the price to another strike", () => {
    expect(pickSolMarket(SOL_MARKETS, 75_200_000n, NOW)!.strikeMicroUsd).toBe(75n * USD);
    // $100 has no real quote, so the nearest quoted strike wins.
    expect(pickSolMarket(SOL_MARKETS, 101n * USD, NOW)!.strikeMicroUsd).toBe(75n * USD);
  });

  it("falls back to the market nearest even odds without a price", () => {
    expect(pickSolMarket(SOL_MARKETS, null, NOW)!.strikeMicroUsd).toBe(73n * USD);
  });

  it("keeps quarter-dollar strikes to the cent", () => {
    const odds = pickSolMarket({ markets: [solMarket(72.2499, "0.5000", "0.5200")] }, 72n * USD, NOW)!;
    expect(odds.strikeMicroUsd).toBe(72_250_000n);
    expect(odds.probabilityPercent).toBe(51);
  });

  it("links to the series page when the event ticker looks wrong", () => {
    const market = solMarket(72.9999, "0.4100", "0.4500", { event_ticker: "KXBTCD-26NOV2017" });
    expect(pickSolMarket({ markets: [market] }, 73n * USD, NOW)!.url).toBe("https://kalshi.com/markets/kxsold");
    const odd = solMarket(72.9999, "0.4100", "0.4500", { event_ticker: "KXSOLD-../x" });
    expect(pickSolMarket({ markets: [odd] }, 73n * USD, NOW)!.url).toBe("https://kalshi.com/markets/kxsold");
  });

  it("never reads an open market as 0% or 100%", () => {
    const high = pickSolMarket({ markets: [solMarket(60.9999, "0.9950", "0.9990")] }, 61n * USD, NOW)!;
    expect(high.probabilityPercent).toBe(99);
    const low = pickSolMarket({ markets: [solMarket(90.9999, "0.0001", "0.0060")] }, 91n * USD, NOW)!;
    expect(low.probabilityPercent).toBe(1);
  });

  it("skips closed, past, non-greater and malformed markets", () => {
    const markets = {
      markets: [
        solMarket(72.9999, "0.4100", "0.4500", { status: "closed" }),
        solMarket(72.9999, "0.4100", "0.4500", { close_time: "2026-11-20T08:00:00Z" }),
        solMarket(72.9999, "0.4100", "0.4500", { strike_type: "between" }),
        solMarket(72.9999, "0.4100", "0.4500", { floor_strike: "73" }),
        solMarket(72.9999, "0.4100", "0.4500", { ticker: undefined }),
        "junk",
      ],
    };
    expect(pickSolMarket(markets, 73n * USD, NOW)).toBeNull();
    expect(pickSolMarket(undefined, 73n * USD, NOW)).toBeNull();
  });
});

const FED_MARKETS = {
  markets: [
    { ticker: "KXFEDDECISION-26DEC-C25", status: "active", yes_bid_dollars: "0.0000", yes_ask_dollars: "0.0100", close_time: "2026-12-09T18:59:00Z" },
    { ticker: "KXFEDDECISION-26DEC-H25", event_ticker: "KXFEDDECISION-26DEC", status: "active", yes_bid_dollars: "0.9100", yes_ask_dollars: "0.9200", close_time: "2026-12-09T18:59:00Z" },
    { ticker: "KXFEDDECISION-26DEC-H0", status: "active", yes_bid_dollars: "0.0300", yes_ask_dollars: "0.0400", close_time: "2026-12-09T18:59:00Z" },
    { ticker: "KXFEDDECISION-26DEC-H26", status: "active", yes_bid_dollars: "0.0400", yes_ask_dollars: "0.0600", close_time: "2026-12-09T18:59:00Z" },
  ],
};

describe("readFedDecision", () => {
  it("names the likeliest decision in plain words", () => {
    expect(readFedDecision(FED_MARKETS, NOW)).toEqual({
      outcome: "a 0.25 point rate rise",
      probabilityPercent: 92,
      ticker: "KXFEDDECISION-26DEC-H25",
      source: "Kalshi",
      url: "https://kalshi.com/markets/kxfeddecision/kxfeddecision-26dec",
    });
  });

  it("shows nothing when the favourite has no quote and only long shots are left", () => {
    const markets = {
      markets: [
        { ticker: "KXFEDDECISION-26DEC-H0", status: "active", yes_bid_dollars: "0.9900", yes_ask_dollars: "1.0000" },
        { ticker: "KXFEDDECISION-26DEC-C25", status: "active", yes_bid_dollars: "0.0100", yes_ask_dollars: "0.0200" },
      ],
    };
    expect(readFedDecision(markets, NOW)).toBeNull();
  });

  it("returns null when nothing is quoted or the event is unknown", () => {
    expect(readFedDecision({ cursor: "", markets: [] }, NOW)).toBeNull();
    expect(readFedDecision({ markets: [{ ticker: "KXFEDDECISION-26DEC-X9", yes_bid_dollars: "0.5", yes_ask_dollars: "0.5" }] }, NOW)).toBeNull();
    expect(readFedDecision(FED_MARKETS, Date.parse("2026-12-10T00:00:00Z"))).toBeNull();
  });
});

describe("readCpi", () => {
  const CPI_MARKETS = {
    markets: [
      { ticker: "KXCPI-26NOV-T-0.2", status: "active", strike_type: "greater", floor_strike: -0.2, yes_bid_dollars: "0.8200", yes_ask_dollars: "0.8300" },
      { ticker: "KXCPI-26NOV-T-0.1", event_ticker: "KXCPI-26NOV", status: "active", strike_type: "greater", floor_strike: -0.1, yes_bid_dollars: "0.4000", yes_ask_dollars: "0.4100" },
      { ticker: "KXCPI-26NOV-T0.0", status: "active", strike_type: "greater", floor_strike: 0, yes_bid_dollars: "0.1300", yes_ask_dollars: "0.1400" },
      { ticker: "KXCPI-26NOV-T0.2", status: "active", strike_type: "greater", floor_strike: 0.2, yes_bid_dollars: "0.0100", yes_ask_dollars: "0.0200" },
    ],
  };

  it("reads the strike nearest even odds", () => {
    const odds = readCpi(CPI_MARKETS, "November", NOW)!;
    expect(odds.outcome).toBe("monthly inflation for November coming in above -0.1%");
    expect(odds.probabilityPercent).toBe(41);
    expect(odds.ticker).toBe("KXCPI-26NOV-T-0.1");
    expect(odds.url).toBe("https://kalshi.com/markets/kxcpi/kxcpi-26nov");
  });

  it("writes a zero or positive strike plainly", () => {
    const odds = readCpi({ markets: [{ ...CPI_MARKETS.markets[2], yes_bid_dollars: "0.5000", yes_ask_dollars: "0.5200" }] }, "November", NOW)!;
    expect(odds.outcome).toBe("monthly inflation for November coming in above 0.0%");
  });

  it("returns null for an empty event", () => {
    expect(readCpi({ markets: [] }, "November", NOW)).toBeNull();
  });
});

describe("readFedResult", () => {
  const market = (suffix: string, result: string) => ({ ticker: `KXFEDDECISION-26OCT-${suffix}`, event_ticker: "KXFEDDECISION-26OCT", status: "finalized", result });

  it("names the decision from the one market that settled yes", () => {
    const answer = readFedResult({ markets: [market("H25", "no"), market("H0", "yes"), market("C25", "no")] });
    expect(answer).toEqual({ text: "The Fed held rates steady", source: "Kalshi", url: "https://kalshi.com/markets/kxfeddecision/kxfeddecision-26oct" });
    expect(readFedResult({ markets: [market("C25", "yes"), market("H0", "no")] })!.text).toBe("The Fed cut rates by 0.25 points");
  });

  it("says nothing before settlement, with two winners, or for an unknown outcome", () => {
    expect(readFedResult({ markets: [market("H0", ""), market("C25", "")] })).toBeNull();
    expect(readFedResult({ markets: [market("H0", "yes"), market("C25", "yes")] })).toBeNull();
    expect(readFedResult({ markets: [market("X9", "yes")] })).toBeNull();
    expect(readFedResult(null)).toBeNull();
  });
});

describe("readCpiResult", () => {
  const market = (strike: number, result: string) => ({
    ticker: `KXCPI-26OCT-T${strike}`,
    event_ticker: "KXCPI-26OCT",
    strike_type: "greater",
    floor_strike: strike,
    status: "finalized",
    result,
  });

  it("pins the figure where neighbouring strikes switch from yes to no", () => {
    const answer = readCpiResult({ markets: [market(0.1, "yes"), market(0.2, "yes"), market(0.3, "no"), market(0.4, "no")] }, "October");
    expect(answer).toEqual({ text: "October inflation came in at 0.3%", source: "Kalshi", url: "https://kalshi.com/markets/kxcpi/kxcpi-26oct" });
    expect(readCpiResult({ markets: [market(-0.2, "yes"), market(-0.1, "no")] }, "May")!.text).toBe("May inflation came in at -0.1%");
  });

  it("gives a range or a bound when the strikes do not pin it", () => {
    expect(readCpiResult({ markets: [market(0.1, "yes"), market(0.4, "no")] }, "October")!.text).toBe("October inflation came in above 0.1%, at most 0.4%");
    expect(readCpiResult({ markets: [market(0.1, "yes")] }, "October")!.text).toBe("October inflation came in above 0.1%");
    expect(readCpiResult({ markets: [market(0.1, "no")] }, "October")!.text).toBe("October inflation came in at 0.1% or less");
  });

  it("says nothing before settlement or when results contradict", () => {
    expect(readCpiResult({ markets: [market(0.2, ""), market(0.3, "")] }, "October")).toBeNull();
    expect(readCpiResult({ markets: [market(0.3, "yes"), market(0.2, "no")] }, "October")).toBeNull();
  });
});
