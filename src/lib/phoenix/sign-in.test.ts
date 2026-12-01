import { describe, expect, it } from "vitest";
import { isPhoenixSignInMessage } from "./sign-in";

const WALLET = "3WzsSyZ4YaxbbYAZY4serBpuUSjoMp4Hi49cjd5TS3wo";
const NONCE = "nonce-aa0e1079-16be-4da2-a09b-7355e20445c4";
// Phoenix's real answer for this wallet, captured from GET /v1/auth/nonce.
const MESSAGE = `phoenix-wallet-login-v1\nwallet:${WALLET}\nnonce:${NONCE}\nexpires_at:2026-12-01T10:33:31.125070306+00:00`;

describe("isPhoenixSignInMessage", () => {
  it("accepts Phoenix's login message for this wallet and nonce", () => {
    expect(isPhoenixSignInMessage({ nonceId: NONCE, message: MESSAGE }, WALLET)).toBe(true);
    expect(isPhoenixSignInMessage({ nonceId: NONCE, message: MESSAGE.replace("+00:00", "Z") }, WALLET)).toBe(true);
  });

  it("refuses another wallet, another nonce, or extra or missing lines", () => {
    expect(isPhoenixSignInMessage({ nonceId: NONCE, message: MESSAGE }, "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin")).toBe(false);
    const other = "nonce-bb0e1079-16be-4da2-a09b-7355e20445c4";
    expect(isPhoenixSignInMessage({ nonceId: other, message: MESSAGE }, WALLET)).toBe(false);
    expect(isPhoenixSignInMessage({ nonceId: NONCE, message: `${MESSAGE}\ntransfer:everything` }, WALLET)).toBe(false);
    expect(isPhoenixSignInMessage({ nonceId: NONCE, message: MESSAGE.split("\n").slice(0, 3).join("\n") }, WALLET)).toBe(false);
  });

  it("refuses a different version, a bad time or a bad nonce id", () => {
    expect(isPhoenixSignInMessage({ nonceId: NONCE, message: MESSAGE.replace("-v1", "-v2") }, WALLET)).toBe(false);
    expect(isPhoenixSignInMessage({ nonceId: NONCE, message: MESSAGE.replace(/expires_at:.*/, "expires_at:soon") }, WALLET)).toBe(false);
    expect(isPhoenixSignInMessage({ nonceId: "anything", message: MESSAGE.replace(NONCE, "anything") }, WALLET)).toBe(false);
  });
});
