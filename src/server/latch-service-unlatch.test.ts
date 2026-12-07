import type { Authority, CollateralAssetMetadata, TraderAddress } from "@ellipsis-labs/rise";
import { beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "@/lib/phoenix/fixtures/sol-market.json";
import { toLiveMarket } from "@/lib/phoenix/market";
import type { LiveAccount } from "@/lib/phoenix/unlatch";

const readLiveAccount = vi.hoisted(() => vi.fn());
const buildPartial = vi.hoisted(() => vi.fn());
const buildFull = vi.hoisted(() => vi.fn());

vi.mock("./env", () => ({
  serverConfig: () => ({ rpcUrl: "http://localhost:8899", builderFeeBps: 0n, slippageBps: 0n, reserveBufferBps: 2_000n }),
}));

vi.mock("@/lib/phoenix/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/phoenix/client")>()),
  createLatchPhoenixContext: () => ({}),
}));

vi.mock("@/lib/phoenix/market", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/phoenix/market")>();
  return { ...actual, loadLiveMarket: async () => live };
});

vi.mock("@/lib/phoenix/unlatch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/phoenix/unlatch")>()),
  readLiveAccount,
  buildPartialUnlatchInstructions: buildPartial,
  buildUnlatchInstructions: buildFull,
}));

vi.mock("@solana/kit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@solana/kit")>()),
  createSolanaRpc: () => ({
    getLatestBlockhash: () => ({ send: async () => ({ value: { blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 100n } }) }),
  }),
}));

const live = toLiveMarket(
  fixture.market,
  fixture.solAsset as unknown as CollateralAssetMetadata,
  { mark_price: 75, oracle_price: 75, current_funding_rate: 0.001 },
  { builderFeeBps: 0n, slippageBps: 0n },
);

const AUTHORITY = "3WzsSyZ4YaxbbYAZY4serBpuUSjoMp4Hi49cjd5TS3wo" as Authority;

const account = (overrides: Partial<LiveAccount> = {}): LiveAccount => ({
  traderAccount: "7LprvF5Rn78Cdb9WsyfyGg9K6Vq3Q9366YJoip1iajVX" as TraderAddress,
  nativeSolLamports: 5_000_000_000n,
  quoteBalanceMicroUsd: 5_000_000n,
  debtMicroUsd: 0n,
  position: { baseLots: -500n, entryPriceQuoteLotsPerBaseLot: 600_000n, unsettledFundingMicroUsd: 0n },
  ...overrides,
});

const { unlatchTransaction } = await import("./latch-service");

beforeEach(() => {
  readLiveAccount.mockReset().mockResolvedValue(account());
  buildPartial.mockReset().mockResolvedValue([]);
  buildFull.mockReset().mockResolvedValue([]);
});

describe("unlatchTransaction", () => {
  it("builds part of the latch for a share below all of it, and reports what it built", async () => {
    const built = await unlatchTransaction(AUTHORITY, undefined, 5_000n);
    expect(built.step).toBe("sign");
    expect(buildFull).not.toHaveBeenCalled();
    const [, , plan] = buildPartial.mock.calls[0];
    expect(plan.closeBaseLots).toBe(250n);
    expect("partial" in built && built.partial).toEqual({
      shareBps: 5_000n,
      closeLamports: plan.closeLamports,
      withdrawLamports: plan.withdrawLamports,
      feeMicroUsd: plan.feeMicroUsd,
    });
  });

  it("takes the full path for 10000 and for no share at all", async () => {
    for (const share of [10_000n, undefined]) {
      buildFull.mockClear();
      const built = await unlatchTransaction(AUTHORITY, undefined, share);
      expect(built.step).toBe("sign");
      expect("partial" in built).toBe(false);
      expect(buildFull).toHaveBeenCalledTimes(1);
    }
    expect(buildPartial).not.toHaveBeenCalled();
  });

  it("answers 409 and builds nothing when the share cannot be split off", async () => {
    readLiveAccount.mockResolvedValue(account({ position: { baseLots: -1n, entryPriceQuoteLotsPerBaseLot: 600_000n, unsettledFundingMicroUsd: 0n } }));
    await expect(unlatchTransaction(AUTHORITY, undefined, 2_500n)).rejects.toMatchObject({ status: 409 });
    expect(buildPartial).not.toHaveBeenCalled();
    expect(buildFull).not.toHaveBeenCalled();
  });
});
