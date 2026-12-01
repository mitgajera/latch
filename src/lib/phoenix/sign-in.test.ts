import { describe, expect, it } from "vitest";
import { isPhoenixSignInMessage } from "./sign-in";

const WALLET = "3WzsSyZ4YaxbbYAZY4serBpuUSjoMp4Hi49cjd5TS3wo";
const NONCE = "nonce-aa0e1079-16be-4da2-a09b-7355e20445c4";
// Phoenix's real answer for this wallet, captured from GET /v1/auth/nonce.
const MESSAGE = `phoenix-wallet-login-v1\nwallet:${WALLET}\nnonce:${NONCE}\nexpires_at:2026-12-01T10:33:31.125070306+00:00`;

// Five minutes before the captured message expires, as when Phoenix had just given it out.
const NOW = Date.parse("2026-12-01T10:28:31Z");
const check = (nonceId: string, message: string, wallet = WALLET, now = NOW) => isPhoenixSignInMessage({ nonceId, message }, wallet, now);

describe("isPhoenixSignInMessage", () => {
  it("accepts Phoenix's login message for this wallet and nonce", () => {
    expect(check(NONCE, MESSAGE)).toBe(true);
    expect(check(NONCE, MESSAGE.replace("+00:00", "Z"))).toBe(true);
  });

  it("refuses another wallet, another nonce, or extra or missing lines", () => {
    expect(check(NONCE, MESSAGE, "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin")).toBe(false);
    expect(check("nonce-bb0e1079-16be-4da2-a09b-7355e20445c4", MESSAGE)).toBe(false);
    expect(check(NONCE, `${MESSAGE}\ntransfer:everything`)).toBe(false);
    expect(check(NONCE, MESSAGE.split("\n").slice(0, 3).join("\n"))).toBe(false);
  });

  it("refuses a different version, a bad time or a bad nonce id", () => {
    expect(check(NONCE, MESSAGE.replace("-v1", "-v2"))).toBe(false);
    expect(check(NONCE, MESSAGE.replace(/expires_at:.*/, "expires_at:soon"))).toBe(false);
    expect(check("anything", MESSAGE.replace(NONCE, "anything"))).toBe(false);
  });

  it("refuses a login that already expired or claims to last far too long", () => {
    // Expired well past the allowed clock drift.
    expect(check(NONCE, MESSAGE, WALLET, Date.parse("2026-12-01T10:40:00Z"))).toBe(false);
    expect(check(NONCE, MESSAGE.replace(/expires_at:.*/, "expires_at:2099-01-01T00:00:00Z"))).toBe(false);
  });

  it("refuses impossible calendar times instead of rolling them forward", () => {
    // 2026-11-31 would roll to 1 December, inside the window, if it were not checked field by field.
    const now = Date.parse("2026-12-01T00:28:00Z");
    expect(check(NONCE, MESSAGE.replace(/expires_at:.*/, "expires_at:2026-12-01T00:33:00Z"), WALLET, now)).toBe(true);
    expect(check(NONCE, MESSAGE.replace(/expires_at:.*/, "expires_at:2026-11-31T00:33:00Z"), WALLET, now)).toBe(false);
    expect(check(NONCE, MESSAGE.replace(/expires_at:.*/, "expires_at:2026-12-01T24:33:00Z"), WALLET, now)).toBe(false);
    expect(check(NONCE, MESSAGE.replace(/expires_at:.*/, "expires_at:2026-12-01T00:33:60Z"), WALLET, now)).toBe(false);
    expect(check(NONCE, MESSAGE.replace(/expires_at:.*/, "expires_at:2026-13-01T00:33:00Z"), WALLET, now)).toBe(false);
  });
});
