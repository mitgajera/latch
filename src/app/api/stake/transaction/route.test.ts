import { beforeEach, describe, expect, it, vi } from "vitest";

const stakeTransaction = vi.fn();
vi.mock("@/server/staking-service", () => ({ stakeTransaction: (...args: unknown[]) => stakeTransaction(...args) }));

const { POST } = await import("./route");

const USER = "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T";

function post(body: unknown) {
  return POST(new Request("http://localhost/api/stake/transaction", { method: "POST", body: JSON.stringify(body) }));
}

describe("POST /api/stake/transaction", () => {
  beforeEach(() => {
    stakeTransaction.mockReset();
  });

  it("builds a stake or an unstake for valid input", async () => {
    stakeTransaction.mockResolvedValue({ transaction: "AQ==", minOut: 7n });
    for (const direction of ["stake", "unstake"]) {
      const response = await post({ authority: USER, direction, token: "msol", amount: "100000000" });
      expect(response.status).toBe(200);
      expect(stakeTransaction).toHaveBeenLastCalledWith(direction, "msol", USER, 100_000_000n);
      expect(await response.json()).toMatchObject({ transaction: "AQ==", minOut: "7" });
    }
  });

  it("refuses a bad address, direction, token or amount without building anything", async () => {
    for (const body of [
      { authority: "nope", direction: "stake", token: "jitosol", amount: "1" },
      { authority: USER, direction: "swap", token: "jitosol", amount: "1" },
      { authority: USER, direction: "stake", amount: "1" },
      { authority: USER, direction: "stake", token: "usdc", amount: "1" },
      { authority: USER, direction: "stake", token: "toString", amount: "1" },
      { authority: USER, direction: "stake", token: "jitosol", amount: "0" },
      { authority: USER, direction: "stake", token: "jitosol", amount: 1 },
    ]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(stakeTransaction).not.toHaveBeenCalled();
  });

  it("blames the Solana network when a chain read fails", async () => {
    stakeTransaction.mockRejectedValue(new Error("rpc unreachable"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await post({ authority: USER, direction: "stake", token: "jitosol", amount: "1" });
    expect(response.status).toBe(502);
    expect((await response.json()).error).toMatch(/Nothing was sent/);
    quiet.mockRestore();
  });
});
