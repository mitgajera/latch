import { beforeEach, describe, expect, it, vi } from "vitest";

const getBalance = vi.fn();
const getAccountInfo = vi.fn();
const unsignedTransaction = vi.fn();

vi.mock("@solana/kit", async (original) => ({
  ...(await original<typeof import("@solana/kit")>()),
  createSolanaRpc: () => ({
    getBalance: (...args: unknown[]) => ({ send: () => getBalance(...args) }),
    getAccountInfo: (...args: unknown[]) => ({ send: () => getAccountInfo(...args) }),
  }),
}));
vi.mock("./latch-service", () => ({
  phoenixContext: () => ({ config: { rpcUrl: "https://rpc.example" } }),
  unsignedTransaction: (...args: unknown[]) => unsignedTransaction(...args),
}));

const { withdrawTransaction } = await import("./withdraw-service");
const { UserError } = await import("./http");

const SENDER = "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T" as Parameters<typeof withdrawTransaction>[0];
const DEST = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const SOL = 1_000_000_000n;

describe("withdrawTransaction", () => {
  beforeEach(() => {
    getBalance.mockReset();
    getAccountInfo.mockReset();
    unsignedTransaction.mockReset();
    unsignedTransaction.mockResolvedValue({ transaction: "AQ==", lastValidBlockHeight: 1n });
  });

  it("reads the balance and destination, then builds one transfer paid by the sender", async () => {
    getBalance.mockResolvedValue({ value: 2n * SOL });
    getAccountInfo.mockResolvedValue({ value: { owner: "11111111111111111111111111111111", executable: false } });
    const built = await withdrawTransaction(SENDER, DEST, SOL);
    expect(built).toMatchObject({ transaction: "AQ==", lamports: SOL, feeLamports: 5_000n, newAddress: false });
    const [rpcUrl, feePayer, instructions] = unsignedTransaction.mock.calls[0];
    expect([rpcUrl, feePayer, instructions.length]).toEqual(["https://rpc.example", SENDER, 1]);
  });

  it("reports a missing destination account as new", async () => {
    getBalance.mockResolvedValue({ value: 2n * SOL });
    getAccountInfo.mockResolvedValue({ value: null });
    expect((await withdrawTransaction(SENDER, DEST, SOL)).newAddress).toBe(true);
  });

  it("turns a refused send into a user error and builds nothing", async () => {
    getBalance.mockResolvedValue({ value: 2n * SOL });
    getAccountInfo.mockResolvedValue({ value: { owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", executable: false } });
    const failure = withdrawTransaction(SENDER, DEST, SOL);
    await expect(failure).rejects.toBeInstanceOf(UserError);
    await expect(failure).rejects.toMatchObject({ status: 422 });
    expect(unsignedTransaction).not.toHaveBeenCalled();
  });

  it("passes the executable flag through, so programs are refused", async () => {
    getBalance.mockResolvedValue({ value: 2n * SOL });
    getAccountInfo.mockResolvedValue({ value: { owner: "BPFLoaderUpgradeab1e11111111111111111111111", executable: true } });
    await expect(withdrawTransaction(SENDER, DEST, SOL)).rejects.toThrow(/program/);
  });
});
