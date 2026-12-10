import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/server/gauge-service", () => ({ solGauge: vi.fn(async () => ({ available: false })) }));

import { solGauge } from "@/server/gauge-service";
import { GET } from "./route";

const request = (ip: string) => new Request("http://localhost/api/gauge", { headers: { "x-real-ip": ip } });

describe("GET /api/gauge", () => {
  it("never throws to the client", async () => {
    vi.mocked(solGauge).mockRejectedValueOnce(new Error("boom"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await GET(request("1.1.1.1"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ available: false });
  });

  it("writes bigints as strings", async () => {
    vi.mocked(solGauge).mockResolvedValueOnce({
      available: true,
      price: 62_100_000n,
      closesAt: "2026-12-06T22:00:00Z",
      ticker: "KXSOLD-26DEC0617",
      url: "https://kalshi.com/markets/kxsold/kxsold-26dec0617",
      points: [{ strikeMicroUsd: 61_000_000n, belowPercent: 24 }],
      headline: "x",
      source: "Kalshi",
      ladders: [],
    });
    const body = await (await GET(request("2.2.2.2"))).json();
    expect(body.price).toBe("62100000");
    expect(body.points).toEqual([{ strikeMicroUsd: "61000000", belowPercent: 24 }]);
  });

  it("limits one client to 60 requests a minute", async () => {
    for (let i = 0; i < 60; i++) expect((await GET(request("3.3.3.3"))).status).toBe(200);
    const limited = await GET(request("3.3.3.3"));
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ available: false });
  });
});
