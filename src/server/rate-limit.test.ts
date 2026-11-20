import { describe, expect, it } from "vitest";
import { UserError } from "./http";
import { RateLimiter, clientIp, enforce } from "./rate-limit";

describe("RateLimiter", () => {
  it("allows up to the limit within the window, then refuses until it slides", () => {
    const limiter = new RateLimiter(2, 1_000);
    expect(limiter.allow("a", 0)).toBe(true);
    expect(limiter.allow("a", 100)).toBe(true);
    expect(limiter.allow("a", 200)).toBe(false);
    expect(limiter.allow("b", 200)).toBe(true);
    expect(limiter.allow("a", 1_050)).toBe(true);
  });

  it("forgets the oldest key once it tracks too many", () => {
    const limiter = new RateLimiter(1, 1_000, 2);
    limiter.allow("a", 0);
    limiter.allow("b", 0);
    limiter.allow("c", 0);
    expect(limiter.allow("a", 1)).toBe(true);
  });
});

describe("enforce", () => {
  it("throws a 429 user error when any key is over its limit", () => {
    const limiter = new RateLimiter(1, 60_000);
    enforce(limiter, "ip:1", "wallet:x");
    expect(() => enforce(limiter, "ip:1")).toThrow(expect.objectContaining({ status: 429 }));
    expect(() => enforce(limiter, "ip:1")).toThrow(UserError);
    expect(() => enforce(limiter, "ip:2", "wallet:x")).toThrow(/Too many requests/);
  });
});

describe("clientIp", () => {
  const req = (headers: Record<string, string>) => new Request("http://x", { headers });

  it("reads only the trusted header and ignores headers a client could spoof", () => {
    const spoofed = req({ "cf-connecting-ip": "6.6.6.6", "x-forwarded-for": "7.7.7.7", "x-real-ip": "1.1.1.1" });
    expect(clientIp(spoofed, "x-real-ip")).toBe("1.1.1.1");
    expect(clientIp(req({ "cf-connecting-ip": "6.6.6.6" }), "x-real-ip")).toBe("unknown");
  });

  it("can be pointed at another proxy's header, taking the first address of a list", () => {
    expect(clientIp(req({ "cf-connecting-ip": "2.2.2.2" }), "cf-connecting-ip")).toBe("2.2.2.2");
    expect(clientIp(req({ "x-forwarded-for": "3.3.3.3, 10.0.0.1" }), "x-forwarded-for")).toBe("3.3.3.3");
  });
});
