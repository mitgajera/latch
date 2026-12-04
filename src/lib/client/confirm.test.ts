import { describe, expect, it } from "vitest";
import { NotConfirmedYet, TransactionFailed, waitForConfirmation } from "./confirm";

const SIG = "sig";
const sequence = (statuses: ("pending" | "confirmed" | "failed" | "throw")[]) => {
  let i = 0;
  return async () => {
    const s = statuses[Math.min(i++, statuses.length - 1)];
    if (s === "throw") throw new Error("network");
    return s;
  };
};

describe("waitForConfirmation", () => {
  it("returns once the transaction is confirmed, riding over missed reads", async () => {
    await expect(waitForConfirmation(SIG, { intervalMs: 1, read: sequence(["pending", "throw", "confirmed"]) })).resolves.toBeUndefined();
  });
  it("says plainly when the transaction failed on chain", async () => {
    await expect(waitForConfirmation(SIG, { intervalMs: 1, read: sequence(["pending", "failed"]) })).rejects.toBeInstanceOf(TransactionFailed);
  });
  it("gives up as not confirmed yet, not as failed, when time runs out", async () => {
    await expect(waitForConfirmation(SIG, { timeoutMs: 20, intervalMs: 5, read: sequence(["pending"]) })).rejects.toBeInstanceOf(NotConfirmedYet);
  });
});
