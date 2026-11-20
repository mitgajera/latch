import { afterEach, describe, expect, it, vi } from "vitest";
import { chance, fetchOdds } from "./odds";

const SOL = {
  strikeMicroUsd: "73000000",
  probabilityPercent: 43,
  closesAt: "2026-11-20T22:00:00Z",
  ticker: "KXSOLD-26NOV2017-T72.9999",
  source: "Kalshi",
  url: "https://kalshi.com/markets/kxsold",
};

function serve(body: unknown, status = 200) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
}

describe("fetchOdds", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("passes a well-formed answer through", async () => {
    const event = { eventId: "rates-2026-12-08", outcome: "rates staying the same", probabilityPercent: 81, ticker: "T", source: "Kalshi", url: "https://kalshi.com/markets/kxfeddecision" };
    serve({ available: true, sol: SOL, events: [event] });
    expect(await fetchOdds()).toEqual({ available: true, sol: SOL, events: [event] });
  });

  it("drops malformed parts and links that do not go to Kalshi", async () => {
    serve({ available: true, sol: { ...SOL, url: "https://evil.example/" }, events: [{ eventId: "x" }, null] });
    expect(await fetchOdds()).toEqual({ available: true, sol: null, events: [] });
  });

  it("reads errors and junk as unavailable", async () => {
    serve({ available: false });
    expect(await fetchOdds()).toEqual({ available: false });
    serve({ error: "boom" }, 500);
    expect(await fetchOdds()).toEqual({ available: false });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("not json")));
    expect(await fetchOdds()).toEqual({ available: false });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("offline");
      }),
    );
    expect(await fetchOdds()).toEqual({ available: false });
  });
});

describe("chance", () => {
  it("picks a or an by how the number is spoken", () => {
    expect(chance(43)).toBe("a 43% chance");
    expect(chance(81)).toBe("an 81% chance");
    expect(chance(8)).toBe("an 8% chance");
    expect(chance(11)).toBe("an 11% chance");
    expect(chance(18)).toBe("an 18% chance");
    expect(chance(1)).toBe("a 1% chance");
  });
});
