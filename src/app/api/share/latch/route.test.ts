import { afterEach, describe, expect, it, vi } from "vitest";
import { shareByIp } from "@/server/share-limits";
import { GET } from "./route";

afterEach(() => vi.unstubAllGlobals());

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe("GET /api/share/latch", () => {
  it("draws a 1200x630 PNG card", async () => {
    // No network in tests: the font fetch fails and the card uses the built in font.
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const response = await GET(new Request("http://localhost/api/share/latch?sol=5&price=148.20&value=741.00"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("public, max-age=300");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.slice(0, 8)]).toEqual(PNG_SIGNATURE);
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(16)).toBe(1200);
    expect(view.getUint32(20)).toBe(630);
  }, 30_000);

  it("rejects junk with a 400", async () => {
    for (const query of ["", "sol=abc&price=1", "sol=5&price=148.20&value=999999", "sol=-5&price=1", "sol=5&price=148.20&cb=1"]) {
      const response = await GET(new Request(`http://localhost/api/share/latch?${query}`));
      expect(response.status).toBe(400);
      expect(await response.json()).toHaveProperty("error");
    }
  });

  it("rate limits one client before drawing", async () => {
    for (let i = 0; i < 60; i += 1) shareByIp.allow("ip:10.9.9.9");
    const response = await GET(
      new Request("http://localhost/api/share/latch?sol=5&price=148.20", { headers: { "x-real-ip": "10.9.9.9" } }),
    );
    expect(response.status).toBe(429);
  });
});
