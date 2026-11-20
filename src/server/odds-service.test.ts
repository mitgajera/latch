import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./latch-service", () => ({
  marketSummary: vi.fn(async () => ({ markPriceMicroUsd: 72_840_000n })),
}));

const NOW = Date.parse("2026-11-20T12:00:00Z");

function answer(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function kalshiStub(url: string): Response {
  const params = new URL(url).searchParams;
  if (url.includes("/events")) {
    return answer({ events: [{ event_ticker: "KXSOLD-26NOV2017", strike_date: "2026-11-20T22:00:00Z" }] });
  }
  const event = params.get("event_ticker");
  if (event === "KXSOLD-26NOV2017") {
    return answer({
      markets: [
        {
          ticker: "KXSOLD-26NOV2017-T72.9999",
          status: "active",
          strike_type: "greater",
          floor_strike: 72.9999,
          yes_bid_dollars: "0.4100",
          yes_ask_dollars: "0.4500",
          close_time: "2026-11-20T22:00:00Z",
        },
      ],
    });
  }
  if (event === "KXFEDDECISION-26DEC") {
    return answer({ markets: [{ ticker: "KXFEDDECISION-26DEC-H0", status: "active", yes_bid_dollars: "0.8000", yes_ask_dollars: "0.8200" }] });
  }
  return answer({ markets: [] });
}

async function freshService() {
  vi.resetModules();
  return import("./odds-service");
}

describe("marketOdds", () => {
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

  it("reads SOL odds and the odds of upcoming events", async () => {
    const fetch = vi.fn(async (url: string) => kalshiStub(url));
    vi.stubGlobal("fetch", fetch);
    const { marketOdds } = await freshService();
    const odds = await marketOdds();
    expect(odds.available).toBe(true);
    if (!odds.available) return;
    expect(odds.sol?.strikeMicroUsd).toBe(73_000_000n);
    expect(odds.sol?.probabilityPercent).toBe(43);
    expect(odds.events).toEqual([expect.objectContaining({ eventId: "rates-2026-12-08", outcome: "rates staying the same", probabilityPercent: 81 })]);
    // Only Kalshi's public read API is asked.
    for (const [url] of fetch.mock.calls) expect(url).toMatch(/^https:\/\/api\.elections\.kalshi\.com\/trade-api\/v2\//);
  });

  it("tries the next SOL event when one fails to load", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/events")) {
          return answer({
            events: [
              { event_ticker: "KXSOLD-26NOV2013", strike_date: "2026-11-20T18:00:00Z" },
              { event_ticker: "KXSOLD-26NOV2017", strike_date: "2026-11-20T22:00:00Z" },
            ],
          });
        }
        if (url.includes("KXSOLD-26NOV2013")) return answer({ error: "busy" }, 503);
        return kalshiStub(url);
      }),
    );
    const { marketOdds } = await freshService();
    const odds = await marketOdds();
    expect(odds.available && odds.sol?.ticker).toBe("KXSOLD-26NOV2017-T72.9999");
  });

  it("serves a cached answer within a minute", async () => {
    const fetch = vi.fn(async (url: string) => kalshiStub(url));
    vi.stubGlobal("fetch", fetch);
    const { marketOdds } = await freshService();
    await Promise.all([marketOdds(), marketOdds()]);
    const calls = fetch.mock.calls.length;
    vi.setSystemTime(NOW + 30_000);
    await marketOdds();
    expect(fetch.mock.calls.length).toBe(calls);
    vi.setSystemTime(NOW + 61_000);
    await marketOdds();
    expect(fetch.mock.calls.length).toBeGreaterThan(calls);
  });

  it("answers { available: false } when Kalshi is blocked", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => answer({ error: "forbidden" }, 403)));
    const { marketOdds } = await freshService();
    expect(await marketOdds()).toEqual({ available: false });
  });

  it("answers { available: false } when the network fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    const { marketOdds } = await freshService();
    expect(await marketOdds()).toEqual({ available: false });
  });
});
