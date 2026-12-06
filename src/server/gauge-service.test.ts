import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./latch-service", () => ({
  marketSummary: vi.fn(async () => ({ markPriceMicroUsd: 62_100_000n })),
}));

const NOW = Date.parse("2026-12-06T16:11:00Z");

function answer(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function market(event: string, close: string, strike: number, bid: string, ask: string) {
  return {
    ticker: `${event}-T${strike}`,
    event_ticker: event,
    status: "active",
    strike_type: "greater",
    floor_strike: strike,
    yes_bid_dollars: bid,
    yes_ask_dollars: ask,
    close_time: close,
  };
}

const EVENTS = {
  events: [
    { event_ticker: "KXSOLD-26DEC0612", strike_date: "2026-12-06T17:00:00Z" },
    { event_ticker: "KXSOLD-26DEC0617", strike_date: "2026-12-06T22:00:00Z" },
    { event_ticker: "KXSOLD-26DEC1117", strike_date: "2026-12-11T22:00:00Z" },
  ],
};

function ladder(event: string, close: string) {
  return answer({
    markets: [
      market(event, close, 56.9999, "0.9000", "0.9900"),
      market(event, close, 60.9999, "0.7400", "0.7800"),
      market(event, close, 61.9999, "0.5200", "0.5300"),
      market(event, close, 62.9999, "0.2700", "0.3000"),
    ],
  });
}

function stub(overrides: Record<string, () => Response> = {}) {
  return vi.fn(async (url: string) => {
    const event = new URL(url).searchParams.get("event_ticker");
    if (event && overrides[event]) return overrides[event]();
    if (url.includes("/events")) return answer(EVENTS);
    if (event === "KXSOLD-26DEC0612") return ladder(event, "2026-12-06T17:00:00Z");
    if (event === "KXSOLD-26DEC0617") return ladder(event, "2026-12-06T22:00:00Z");
    if (event === "KXSOLD-26DEC1117") return ladder(event, "2026-12-11T22:00:00Z");
    return answer({ markets: [] });
  });
}

async function freshService() {
  vi.resetModules();
  return import("./gauge-service");
}

describe("solGauge", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reads the soonest event at least two hours from its close", async () => {
    const fetch = stub();
    vi.stubGlobal("fetch", fetch);
    const { solGauge } = await freshService();
    const gauge = await solGauge();
    expect(gauge).toEqual({
      available: true,
      price: 62_100_000n,
      closesAt: "2026-12-06T22:00:00Z",
      ticker: "KXSOLD-26DEC0617",
      url: "https://kalshi.com/markets/kxsold/kxsold-26dec0617",
      points: [
        { strikeMicroUsd: 57_000_000n, belowPercent: 5.5 },
        { strikeMicroUsd: 61_000_000n, belowPercent: 24 },
        { strikeMicroUsd: 62_000_000n, belowPercent: 47.5 },
        { strikeMicroUsd: 63_000_000n, belowPercent: 71.5 },
      ],
      headline: "Traders see a 24% chance SOL closes below $61 today, 6% below $57.",
    });
    expect(fetch.mock.calls.some(([url]) => url.includes("KXSOLD-26DEC0612"))).toBe(false);
    for (const [url] of fetch.mock.calls) expect(url).toMatch(/^https:\/\/api\.elections\.kalshi\.com\/trade-api\/v2\//);
  });

  it("rolls over to the next event when today's has no usable ladder or fails", async () => {
    vi.stubGlobal("fetch", stub({ "KXSOLD-26DEC0617": () => answer({ markets: [] }) }));
    let gauge = await (await freshService()).solGauge();
    expect(gauge.available && gauge.ticker).toBe("KXSOLD-26DEC1117");
    expect(gauge.available && gauge.headline).toMatch(/ on Dec 11, /);

    vi.stubGlobal("fetch", stub({ "KXSOLD-26DEC0617": () => answer({ error: "busy" }, 503) }));
    gauge = await (await freshService()).solGauge();
    expect(gauge.available && gauge.ticker).toBe("KXSOLD-26DEC1117");
  });

  it("serves a cached answer within a minute", async () => {
    const fetch = stub();
    vi.stubGlobal("fetch", fetch);
    const { solGauge } = await freshService();
    await Promise.all([solGauge(), solGauge()]);
    const calls = fetch.mock.calls.length;
    vi.setSystemTime(NOW + 30_000);
    await solGauge();
    expect(fetch.mock.calls.length).toBe(calls);
    vi.setSystemTime(NOW + 61_000);
    await solGauge();
    expect(fetch.mock.calls.length).toBeGreaterThan(calls);
  });

  it("answers { available: false } when Kalshi is blocked or the network fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => answer({ error: "forbidden" }, 403)));
    expect(await (await freshService()).solGauge()).toEqual({ available: false });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    expect(await (await freshService()).solGauge()).toEqual({ available: false });
  });
});
