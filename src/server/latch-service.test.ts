import type { CollateralAssetMetadata, TraderAddress } from "@ellipsis-labs/rise";
import { describe, expect, it } from "vitest";
import fixture from "@/lib/phoenix/fixtures/sol-market.json";
import { toLiveMarket } from "@/lib/phoenix/market";
import type { LiveAccount } from "@/lib/phoenix/unlatch";
import { resolveMarketForPosition } from "@/lib/latch/market";
import { liquidationPriceMicroUsd } from "@/lib/latch/risk";
import { addSolMessage, latchPreview, partialUnlatchPlan, summarizeAccount, unlatchPlan } from "./latch-service";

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
      autopilot: false,
    });
    // SOL kept ready for autopilot is marked so the app does not offer to bring it back.
    expect(summarizeAccount(live, account({ debtMicroUsd: 0n, delegated: true }, 0n), 2_000n)).toEqual({
      status: "reserve",
      reserveLamports: 5_000_000_000n,
      autopilot: true,
    });
    expect(
      summarizeAccount(live, account({ debtMicroUsd: 0n, nativeSolLamports: 0n, quoteBalanceMicroUsd: 1_250_000n }, 0n), 2_000n),
    ).toEqual({ status: "cash", usdcMicroUsd: 1_250_000n });
    expect(
      summarizeAccount(live, account({ debtMicroUsd: 0n, nativeSolLamports: 0n, quoteBalanceMicroUsd: 0n }, 0n), 2_000n),
    ).toEqual({ status: "empty" });
  });
});

describe("addSolMessage", () => {
  it("asks for the SOL the wallet is short, rounded up to 0.0001 SOL", () => {
    // A wallet holding only the 0.0004 SOL reserve, facing a new token account's rent and the fee.
    expect(addSolMessage(2_044_280n, 400_000n)).toBe(
      "Add at least 0.0017 SOL to your wallet to cover the network fee and a one-time account fee, then try again.",
    );
    expect(addSolMessage(1_000_001n, 1_000_000n)).toMatch(/^Add at least 0\.0001 SOL/);
  });
});

describe("partial unlatch", () => {
  it("offers each share with the SOL it frees, the fee, and what stays latched", () => {
    const summary = summarizeAccount(live, account({ quoteBalanceMicroUsd: 5_000_000n, debtMicroUsd: 0n }), 2_000n);
    if (summary.status !== "latched") throw new Error("expected a latch");
    expect(summary.unlatch.partials.map((p) => p.shareBps)).toEqual([2_500n, 5_000n, 7_500n]);
    for (const p of summary.unlatch.partials) {
      expect(p.closeLamports + p.remainingShortLamports).toBe(summary.shortLamports);
      expect(p.withdrawLamports).toBeGreaterThan(0n);
      expect(p.withdrawLamports).toBeLessThanOrEqual((summary.collateralLamports * p.shareBps) / 10_000n);
      expect(p.remainingHeldValueMicroUsd).toBe((p.remainingShortLamports * summary.entryPriceMicroUsd) / 1_000_000_000n);
    }
  });

  it("counts unsettled funding owed, so the rest liquidates no sooner than the whole latch does", () => {
    const owing = account({ quoteBalanceMicroUsd: 5_000_000n, debtMicroUsd: 0n }, -500n, -20_000_000n);
    const clean = partialUnlatchPlan(live, account({ quoteBalanceMicroUsd: 5_000_000n, debtMicroUsd: 0n }), 500n, 5_000n, 2_000n)!;
    const plan = partialUnlatchPlan(live, owing, 500n, 5_000n, 2_000n)!;
    expect(plan.withdrawLamports).toBeLessThan(clean.withdrawLamports);
    expect(plan.remaining.usdcBalanceMicroUsd).toBe(5_000_000n - 20_000_000n + plan.pnlMicroUsd - plan.feeMicroUsd);
    const summary = summarizeAccount(live, owing, 2_000n);
    if (summary.status !== "latched") throw new Error("expected a latch");
    expect(summary.liquidationPriceMicroUsd).not.toBeNull();
    const rest = resolveMarketForPosition(live.base, live.tiers, live.curve, plan.remaining.collateralLamports, plan.remaining.shortLamports);
    expect(liquidationPriceMicroUsd(plan.remaining, rest)!).toBeGreaterThanOrEqual(BigInt(summary.liquidationPriceMicroUsd!));
  });

  it("offers no partial for a latch too small to split", () => {
    const summary = summarizeAccount(live, account({}, -1n), 2_000n);
    if (summary.status !== "latched") throw new Error("expected a latch");
    expect(summary.unlatch.partials).toEqual([]);
  });
});
