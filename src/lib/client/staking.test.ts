import { describe, expect, it } from "vitest";
import type { StakedToken, StakingSummary } from "./api";
import { UNSTAKE_FEE_MARGIN_LAMPORTS, lamportsToTokens, tokensToLamports, unstakeAtomsFor, unstakePlanFor } from "./staking";

const rate = { totalLamports: 13_148_082_524n, poolTokenSupply: 10_000_000_000n };

describe("conversions", () => {
  it("matches the pool rate", () => {
    expect(tokensToLamports(1_000_000_000n, rate)).toBe(1_314_808_252n);
    expect(lamportsToTokens(1_314_808_253n, rate)).toBe(1_000_000_000n);
  });
});

describe("unstakeAtomsFor", () => {
  it("asks for nothing when nothing is short", () => {
    expect(unstakeAtomsFor(0n, 5n, rate)).toBe(0n);
  });

  it("unstakes enough that the worst accepted price still covers the shortfall and fees", () => {
    for (const short of [1n, 10_000_000n, 1_234_567_891n]) {
      const atoms = unstakeAtomsFor(short, 10n ** 12n, rate)!;
      const worst = (tokensToLamports(atoms, rate) * 9_850n) / 10_000n;
      expect(worst).toBeGreaterThanOrEqual(short + UNSTAKE_FEE_MARGIN_LAMPORTS);
      // And not much more than that.
      expect(worst).toBeLessThan(short + UNSTAKE_FEE_MARGIN_LAMPORTS + 10n);
    }
  });

  it("uses everything held when that is just enough, and gives null when it is not", () => {
    const short = 1_000_000_000n;
    const exact = unstakeAtomsFor(short, 10n ** 12n, rate)!;
    expect(unstakeAtomsFor(short, exact, rate)).toBe(exact);
    expect(unstakeAtomsFor(short, exact - 1n, rate)).toBeNull();
    expect(unstakeAtomsFor(short, 0n, rate)).toBeNull();
  });
});

describe("unstakePlanFor", () => {
  const pool = { totalLamports: rate.totalLamports.toString(), poolTokenSupply: rate.poolTokenSupply.toString() };
  const held = (id: StakedToken["id"], atoms: bigint, priced = true): StakedToken => ({
    id,
    symbol: id,
    atoms: atoms.toString(),
    valueLamports: priced ? tokensToLamports(atoms, rate).toString() : null,
    pool: priced ? pool : null,
    yearlyRate: null,
  });
  const summary = (tokens: StakedToken[]): StakingSummary => ({
    walletLamports: "0",
    stakeableLamports: "0",
    reserveLamports: "0",
    minStakeLamports: "0",
    unstakeAllowanceBps: "150",
    stakedLamports: "0",
    tokens,
  });

  it("unstakes from the largest holding that covers the shortfall alone", () => {
    const plan = unstakePlanFor(500_000_000n, summary([held("jitosol", 600_000_000n), held("msol", 2_000_000_000n)]));
    expect(plan).toEqual({ token: "msol", symbol: "msol", atoms: unstakeAtomsFor(500_000_000n, 2_000_000_000n, rate) });
  });

  it("asks for more when the server allows a wider gap", () => {
    const wide = unstakeAtomsFor(500_000_000n, 10n ** 12n, rate, 300n)!;
    expect(wide).toBeGreaterThan(unstakeAtomsFor(500_000_000n, 10n ** 12n, rate)!);
    expect((tokensToLamports(wide, rate) * 9_700n) / 10_000n).toBeGreaterThanOrEqual(500_000_000n + UNSTAKE_FEE_MARGIN_LAMPORTS);
    expect(unstakeAtomsFor(1n, 10n ** 12n, rate, 10_000n)).toBeNull();
  });

  it("skips holdings it cannot price or that hold nothing, and gives null when no single one is enough", () => {
    expect(unstakePlanFor(500_000_000n, summary([held("msol", 5_000_000_000n, false), held("inf", 0n), held("bsol", 600_000_000n)]))?.token).toBe("bsol");
    expect(unstakePlanFor(2_000_000_000n, summary([held("jitosol", 1_000_000_000n), held("msol", 1_000_000_000n)]))).toBeNull();
    expect(unstakePlanFor(1n, summary([]))).toBeNull();
  });
});
