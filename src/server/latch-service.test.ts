import type { CollateralAssetMetadata, TraderAddress } from "@ellipsis-labs/rise";
import { describe, expect, it } from "vitest";
import fixture from "@/lib/phoenix/fixtures/sol-market.json";
import { toLiveMarket } from "@/lib/phoenix/market";
import type { LiveAccount } from "@/lib/phoenix/unlatch";
import { latchPreview, summarizeAccount, unlatchPlan } from "./latch-service";

const live = toLiveMarket(
  fixture.market,
  fixture.solAsset as unknown as CollateralAssetMetadata,
  { mark_price: 75, oracle_price: 75, current_funding_rate: 0.001 },
  { builderFeeBps: 0n, slippageBps: 0n },
);

const account = (overrides: Partial<LiveAccount> = {}, baseLots = -500n, funding = 0n): LiveAccount => ({
  traderAccount: "7LprvF5Rn78Cdb9WsyfyGg9K6Vq3Q9366YJoip1iajVX" as TraderAddress,
  nativeSolLamports: 5_000_000_000n,
  quoteBalanceMicroUsd: -150_000n,
  debtMicroUsd: 150_000n,
  position: {
    baseLots,
    entryPriceQuoteLotsPerBaseLot: 600_000n,
    unsettledFundingMicroUsd: funding,
  },
  ...overrides,
});

describe("latchPreview", () => {
  it("prices a first latch for a wallet with no Phoenix account", () => {
    const preview = latchPreview(live, null, 5_000_000_000n);
    expect(preview.needsOnboarding).toBe(true);
    expect(preview.quote.lockedValueMicroUsd).toBe(375_000_000n);
    expect(preview.safety).toBe("safe");
    expect(preview.liquidationPriceMicroUsd! * 100n / 75_000_000n).toBe(454n);
  });

  it("blends a second latch into the existing short at its entry price", () => {
    const first = latchPreview(live, null, 5_000_000_000n);
    const second = latchPreview(live, account(), 5_000_000_000n);
    expect(second.needsOnboarding).toBe(false);
    expect(second.liquidationPriceMicroUsd!).toBeLessThan(first.liquidationPriceMicroUsd!);
    expect(second.liquidationPriceMicroUsd! * 100n / 67_500_000n).toBe(454n);
  });

  it("refuses an account holding a long it did not open", () => {
    expect(() => latchPreview(live, account({}, 300n), 1_000_000_000n)).toThrow(/long SOL position/);
  });

  it("turns engine input errors into user errors", () => {
    expect(() => latchPreview(live, null, 1_000n)).toThrow(/minimum size/);
  });
});

describe("unlatchPlan", () => {
  it("rebuilds the position from Phoenix's entry price ($60), closing at $75", () => {
    const { quote } = unlatchPlan(live, account(), 500n, 2_000n);
    expect(quote.pnlMicroUsd).toBe(-75_000_000n);
  });

  it("holds back more SOL when unsettled funding is owed", () => {
    const clean = unlatchPlan(live, account(), 500n, 2_000n).plan;
    const owing = unlatchPlan(live, account({}, -500n, -20_000_000n), 500n, 2_000n).plan;
    expect(owing.reserveLamports).toBeGreaterThan(clean.reserveLamports);
    expect(owing.withdrawNowLamports + owing.reserveLamports).toBe(5_000_000_000n);
  });
});

describe("summarizeAccount", () => {
  it("reports a wallet with no Phoenix account as new", () => {
    expect(summarizeAccount(live, null, 2_000n)).toEqual({ status: "new" });
  });

  it("summarises a latched position with Phoenix's entry price", () => {
    const summary = summarizeAccount(live, account(), 2_000n);
    expect(summary.status).toBe("latched");
    if (summary.status !== "latched") return;
    expect(summary.heldValueMicroUsd).toBe(300_000_000n);
    expect(summary.entryPriceMicroUsd).toBe(60_000_000n);
    expect(summary.unlatch.plan.withdrawNowLamports + summary.unlatch.plan.reserveLamports).toBe(5_000_000_000n);
  });

  it("separates settling, reserve and empty accounts", () => {
    expect(summarizeAccount(live, account({ debtMicroUsd: 5n }, 0n), 2_000n)).toEqual({ status: "settling", debtMicroUsd: 5n });
    expect(summarizeAccount(live, account({ debtMicroUsd: 0n }, 0n), 2_000n)).toEqual({
      status: "reserve",
      reserveLamports: 5_000_000_000n,
    });
    expect(
      summarizeAccount(live, account({ debtMicroUsd: 0n, nativeSolLamports: 0n, quoteBalanceMicroUsd: 1_250_000n }, 0n), 2_000n),
    ).toEqual({ status: "cash", usdcMicroUsd: 1_250_000n });
    expect(
      summarizeAccount(live, account({ debtMicroUsd: 0n, nativeSolLamports: 0n, quoteBalanceMicroUsd: 0n }, 0n), 2_000n),
    ).toEqual({ status: "empty" });
  });
});
