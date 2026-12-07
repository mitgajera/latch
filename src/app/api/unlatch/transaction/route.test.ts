import { beforeEach, describe, expect, it, vi } from "vitest";

const unlatchTransaction = vi.fn();
vi.mock("@/server/latch-service", () => ({ unlatchTransaction: (...args: unknown[]) => unlatchTransaction(...args) }));

const { POST } = await import("./route");

const WALLET = "3WzsSyZ4YaxbbYAZY4serBpuUSjoMp4Hi49cjd5TS3wo";
const NONCE = "nonce-aa0e1079-16be-4da2-a09b-7355e20445c4";
const SIGNATURE = "5".repeat(87);

function post(body: unknown) {
  return POST(new Request("http://localhost/api/unlatch/transaction", { method: "POST", body: JSON.stringify(body) }));
}

describe("POST /api/unlatch/transaction", () => {
  beforeEach(() => {
    unlatchTransaction.mockReset();
    unlatchTransaction.mockResolvedValue({ step: "nothing" });
  });

  it("works without a Phoenix sign-in, as before", async () => {
    expect((await post({ authority: WALLET })).status).toBe(200);
    expect(unlatchTransaction).toHaveBeenCalledWith(WALLET, undefined, undefined);
  });

  it("passes a well-formed Phoenix sign-in through", async () => {
    expect((await post({ authority: WALLET, phoenixSignIn: { nonceId: NONCE, signature: SIGNATURE } })).status).toBe(200);
    expect(unlatchTransaction).toHaveBeenCalledWith(WALLET, { nonceId: NONCE, signature: SIGNATURE }, undefined);
  });

  it("refuses a malformed sign-in before reaching Phoenix", async () => {
    for (const phoenixSignIn of [null, "x", { nonceId: "bad", signature: SIGNATURE }, { nonceId: NONCE, signature: "base64+/==" }]) {
      expect((await post({ authority: WALLET, phoenixSignIn })).status).toBe(400);
    }
    expect(unlatchTransaction).not.toHaveBeenCalled();
  });

  it("passes one of the slider's shares through as a bigint", async () => {
    for (const share of ["2500", "5000", "7500", "10000"]) {
      expect((await post({ authority: WALLET, shareBps: share })).status).toBe(200);
      expect(unlatchTransaction).toHaveBeenLastCalledWith(WALLET, undefined, BigInt(share));
    }
  });

  it("refuses any other share", async () => {
    for (const shareBps of [2500, "0", "1", "9999", "10001", "-2500", "25%", "toString", null, {}]) {
      expect((await post({ authority: WALLET, shareBps })).status).toBe(400);
    }
    expect(unlatchTransaction).not.toHaveBeenCalled();
  });
});
