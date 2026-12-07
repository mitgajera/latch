import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const unlatchTransaction = vi.fn();
const partialUnlatchTransaction = vi.fn();
vi.mock("./api", () => ({
  api: {
    unlatchTransaction: (...args: unknown[]) => unlatchTransaction(...args),
    partialUnlatchTransaction: (...args: unknown[]) => partialUnlatchTransaction(...args),
  },
}));

const { buildPartialUnlatch, buildUnlatch } = await import("./unlatch");

const WALLET = "3WzsSyZ4YaxbbYAZY4serBpuUSjoMp4Hi49cjd5TS3wo";
const NONCE = "nonce-aa0e1079-16be-4da2-a09b-7355e20445c4";
const MESSAGE = `phoenix-wallet-login-v1\nwallet:${WALLET}\nnonce:${NONCE}\nexpires_at:2026-12-01T10:33:31.125070306+00:00`;
const NOTHING = "There is nothing left to bring back.";

describe("buildUnlatch", () => {
  beforeEach(() => {
    unlatchTransaction.mockReset();
    // The captured message expires at 10:33; check it as Phoenix had just given it out.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T10:28:31Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the transaction to sign when no sign-in is needed", async () => {
    unlatchTransaction.mockResolvedValue({ step: "sign", transaction: "AQ==" });
    const signMessage = vi.fn();
    expect(await buildUnlatch(WALLET, signMessage, NOTHING)).toEqual({ transaction: "AQ==" });
    expect(signMessage).not.toHaveBeenCalled();
  });

  it("signs Phoenix's login message, then asks again with the signature", async () => {
    unlatchTransaction
      .mockResolvedValueOnce({ step: "login-needed", challenge: { nonceId: NONCE, message: MESSAGE } })
      .mockResolvedValueOnce({ step: "sign", transaction: "AQ==" });
    const signMessage = vi.fn().mockResolvedValue("sig58");
    expect(await buildUnlatch(WALLET, signMessage, NOTHING)).toEqual({ transaction: "AQ==" });
    expect(signMessage).toHaveBeenCalledWith(MESSAGE);
    expect(unlatchTransaction).toHaveBeenLastCalledWith(WALLET, { nonceId: NONCE, signature: "sig58" });
  });

  it("never signs a message that is not Phoenix's login for this wallet", async () => {
    const forged = MESSAGE.replace(WALLET, "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin");
    unlatchTransaction.mockResolvedValue({ step: "login-needed", challenge: { nonceId: NONCE, message: forged } });
    const signMessage = vi.fn();
    expect(await buildUnlatch(WALLET, signMessage, NOTHING)).toHaveProperty("reason");
    expect(signMessage).not.toHaveBeenCalled();
  });

  it("stops calmly when the sign-in is cancelled or Phoenix gave no message", async () => {
    unlatchTransaction.mockResolvedValue({ step: "login-needed", challenge: { nonceId: NONCE, message: MESSAGE } });
    expect(await buildUnlatch(WALLET, vi.fn().mockRejectedValue(new Error("User rejected")), NOTHING)).toEqual({
      reason: expect.stringMatching(/not completed/),
    });
    unlatchTransaction.mockResolvedValue({ step: "login-needed", challenge: null });
    expect(await buildUnlatch(WALLET, vi.fn(), NOTHING)).toEqual({ reason: expect.stringMatching(/could not start/) });
  });

  it("does not loop when Phoenix still wants a sign-in after one", async () => {
    unlatchTransaction.mockResolvedValue({ step: "login-needed", challenge: { nonceId: NONCE, message: MESSAGE } });
    const signMessage = vi.fn().mockResolvedValue("sig58");
    expect(await buildUnlatch(WALLET, signMessage, NOTHING)).toHaveProperty("reason");
    expect(signMessage).toHaveBeenCalledTimes(1);
    expect(unlatchTransaction).toHaveBeenCalledTimes(2);
  });
});

describe("buildPartialUnlatch", () => {
  const reviewed = {
    shareBps: "5000",
    closeLamports: "2500000000",
    withdrawLamports: "2490000000",
    feeMicroUsd: "90000",
    remainingShortLamports: "2500000000",
    remainingHeldValueMicroUsd: "150000000",
  };
  const built = (partial: Partial<typeof reviewed>) => ({
    step: "sign",
    transaction: "AQ==",
    partial: { shareBps: "5000", closeLamports: "2500000000", withdrawLamports: "2490000000", feeMicroUsd: "90000", ...partial },
  });

  beforeEach(() => partialUnlatchTransaction.mockReset());

  it("asks for the reviewed share and signs what matches it", async () => {
    partialUnlatchTransaction.mockResolvedValue(built({}));
    expect(await buildPartialUnlatch(WALLET, reviewed)).toEqual({ transaction: "AQ==", withdrawLamports: "2490000000" });
    expect(partialUnlatchTransaction).toHaveBeenCalledWith(WALLET, 5_000n);
  });

  it("accepts a little less SOL back from a small price move, and refuses more than that", async () => {
    // 2% under 2.49 SOL is 2.4402 SOL.
    partialUnlatchTransaction.mockResolvedValue(built({ withdrawLamports: "2440200000" }));
    expect(await buildPartialUnlatch(WALLET, reviewed)).toEqual({ transaction: "AQ==", withdrawLamports: "2440200000" });
    partialUnlatchTransaction.mockResolvedValue(built({ withdrawLamports: "2440199999" }));
    expect(await buildPartialUnlatch(WALLET, reviewed)).toEqual({ reason: expect.stringMatching(/price moved/) });
  });

  it("refuses a build for another share, another amount closed, or no partial at all", async () => {
    for (const answer of [
      built({ shareBps: "7500" }),
      built({ closeLamports: "2600000000" }),
      { step: "sign", transaction: "AQ==" },
      { step: "nothing" },
    ]) {
      partialUnlatchTransaction.mockResolvedValue(answer);
      expect(await buildPartialUnlatch(WALLET, reviewed)).toHaveProperty("reason");
    }
  });
});
