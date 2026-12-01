import { beforeEach, describe, expect, it, vi } from "vitest";

const withdrawTransaction = vi.fn();
vi.mock("@/server/withdraw-service", () => ({ withdrawTransaction: (...args: unknown[]) => withdrawTransaction(...args) }));

const { POST } = await import("./route");

const SENDER = "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T";
const DEST = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";

function post(body: unknown) {
  return POST(new Request("http://localhost/api/withdraw/transaction", { method: "POST", body: JSON.stringify(body) }));
}

describe("POST /api/withdraw/transaction", () => {
  beforeEach(() => withdrawTransaction.mockReset());

  it("builds a transfer for valid input", async () => {
    withdrawTransaction.mockResolvedValue({ transaction: "AQ==", lamports: 5n, feeLamports: 5000n, newAddress: false });
    const response = await post({ authority: SENDER, destination: DEST, lamports: "5" });
    expect(response.status).toBe(200);
    expect(withdrawTransaction).toHaveBeenCalledWith(SENDER, DEST, 5n);
    expect(await response.json()).toMatchObject({ transaction: "AQ==", lamports: "5", feeLamports: "5000" });
  });

  it("blames the Solana network, not Phoenix, when a chain read fails", async () => {
    withdrawTransaction.mockRejectedValue(new Error("fetch failed"));
    const response = await post({ authority: SENDER, destination: DEST, lamports: "5" });
    expect(response.status).toBe(502);
    expect((await response.json()).error).toMatch(/Solana network/);
  });

  it("rejects a bad address or amount before touching the chain", async () => {
    expect((await post({ authority: SENDER, destination: "not-an-address", lamports: "5" })).status).toBe(400);
    expect((await post({ authority: SENDER, destination: DEST, lamports: "0" })).status).toBe(400);
    expect((await post({ authority: SENDER, destination: DEST, lamports: 5 })).status).toBe(400);
    expect(withdrawTransaction).not.toHaveBeenCalled();
  });
});
