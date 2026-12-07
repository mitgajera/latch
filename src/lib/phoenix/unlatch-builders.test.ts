import type { Authority } from "@ellipsis-labs/rise";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PartialUnlatch } from "@/lib/latch/unlatch";
import type { LatchPhoenixContext } from "./client";

const placeOrder = vi.hoisted(() => vi.fn());
const withdraw = vi.hoisted(() => vi.fn());

vi.mock("@ellipsis-labs/rise", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@ellipsis-labs/rise")>()),
  buildPlaceMarketOrderFlow: placeOrder,
  buildWithdrawNativeSolIx: withdraw,
  orderPriceUsdToTicksWithMarketParams: () => 7_336n,
  getPhoenixTraderSubaccountAddress: async () => "TraderAccount1111111111111111111111111111111",
}));

const { buildPartialUnlatchInstructions } = await import("./unlatch");
const { buildCloseInstructions, buildReduceInstructions } = await import("./transactions");

const AUTHORITY = "3WzsSyZ4YaxbbYAZY4serBpuUSjoMp4Hi49cjd5TS3wo" as Authority;
const ctx = {
  phoenix: {
    exchange: {
      ready: async () => ({
        markets: [{ symbol: "SOL", tickSize: 1_000n, baseLotsDecimals: 2 }],
        exchange: { perpAssetMap: "map", withdrawQueue: "queue", globalTraderIndex: ["index"], activeTraderBuffer: ["buffer"] },
      }),
    },
  },
  instructions: { addresses: { phoenixProgramAddress: "program", logAuthorityAddress: "log", globalConfigurationAddress: "config" } },
} as unknown as LatchPhoenixContext;

const partial: PartialUnlatch = {
  shareBps: 5_000n,
  closeBaseLots: 250n,
  closeLamports: 2_500_000_000n,
  worstPriceMicroUsd: 73_365_000n,
  pnlMicroUsd: -912_500n,
  feeMicroUsd: 165_072n,
  withdrawLamports: 2_480_000_000n,
  remaining: { collateralLamports: 2_520_000_000n, shortLamports: 2_500_000_000n, entryPriceMicroUsd: 73_000_000n, usdcBalanceMicroUsd: 0n },
};

beforeEach(() => {
  placeOrder.mockReset().mockResolvedValue({ instructions: [{ order: true }] });
  withdraw.mockReset().mockReturnValue({ withdraw: true });
});

describe("buildReduceInstructions", () => {
  it("places a reduce-only buy that must fill in full within the price limit", async () => {
    await buildReduceInstructions(ctx, { authority: AUTHORITY, baseLots: 250n, worstPriceMicroUsd: 73_365_000n });
    const [order] = placeOrder.mock.calls[0];
    expect(order).toMatchObject({ authority: AUTHORITY, symbol: "SOL", isReduceOnly: true, numBaseLots: 250n, minBaseLotsToFill: 250n, priceInTicksLimit: 7_336n });
  });

  it("refuses nothing to close", async () => {
    await expect(buildReduceInstructions(ctx, { authority: AUTHORITY, baseLots: 0n, worstPriceMicroUsd: 1n })).rejects.toThrow(RangeError);
  });

  it("closes the whole latch the same way as before", async () => {
    const quote = { worstPriceMicroUsd: 73_365_000n } as Parameters<typeof buildCloseInstructions>[1]["quote"];
    await buildCloseInstructions(ctx, { authority: AUTHORITY, shortBaseLots: 500n, quote });
    expect(placeOrder.mock.calls[0][0]).toMatchObject({ isReduceOnly: true, numBaseLots: 500n, minBaseLotsToFill: 500n });
  });
});

describe("buildPartialUnlatchInstructions", () => {
  it("closes the planned lots, then withdraws exactly the planned SOL to the owner", async () => {
    const instructions = await buildPartialUnlatchInstructions(ctx, AUTHORITY, partial);
    expect(instructions).toEqual([{ order: true }, { withdraw: true }]);
    expect(placeOrder.mock.calls[0][0]).toMatchObject({ isReduceOnly: true, numBaseLots: 250n, minBaseLotsToFill: 250n });
    expect(withdraw.mock.calls[0][0]).toMatchObject({ trader: AUTHORITY, destination: AUTHORITY, action: { kind: "withExcess", lamports: 2_480_000_000n } });
  });

  it("refuses a plan that frees nothing", async () => {
    await expect(buildPartialUnlatchInstructions(ctx, AUTHORITY, { ...partial, withdrawLamports: 0n })).rejects.toThrow(RangeError);
  });
});
