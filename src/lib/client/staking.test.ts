import { describe, expect, it } from "vitest";
import { UNSTAKE_FEE_MARGIN_LAMPORTS, jitoToLamports, lamportsToJito, unstakeAtomsFor, yearlyRateText } from "./staking";

const rate = { totalLamports: 13_148_082_524n, poolTokenSupply: 10_000_000_000n };

describe("yearlyRateText", () => {
  it("rounds to a whole percent and falls back to about 5%", () => {
    expect(yearlyRateText(0.0488)).toBe("about 5% a year");
    expect(yearlyRateText(0.071)).toBe("about 7% a year");
    expect(yearlyRateText(null)).toBe("about 5% a year");
    expect(yearlyRateText(0.001)).toBe("about 1% a year");
  });
});

describe("conversions", () => {
  it("matches the pool rate", () => {
    expect(jitoToLamports(1_000_000_000n, rate)).toBe(1_314_808_252n);
    expect(lamportsToJito(1_314_808_253n, rate)).toBe(1_000_000_000n);
  });
});

describe("unstakeAtomsFor", () => {
  it("asks for nothing when nothing is short", () => {
    expect(unstakeAtomsFor(0n, 5n, rate)).toBe(0n);
  });

  it("unstakes enough that the worst accepted price still covers the shortfall and fees", () => {
    for (const short of [1n, 10_000_000n, 1_234_567_891n]) {
      const atoms = unstakeAtomsFor(short, 10n ** 12n, rate)!;
      const worst = (jitoToLamports(atoms, rate) * 9_850n) / 10_000n;
      expect(worst).toBeGreaterThanOrEqual(short + UNSTAKE_FEE_MARGIN_LAMPORTS);
      // And not much more than that.
      expect(worst).toBeLessThan(short + UNSTAKE_FEE_MARGIN_LAMPORTS + 10n);
    }
  });

  it("uses everything staked when that is just enough, and gives null when it is not", () => {
    const short = 1_000_000_000n;
    const exact = unstakeAtomsFor(short, 10n ** 12n, rate)!;
    expect(unstakeAtomsFor(short, exact, rate)).toBe(exact);
    expect(unstakeAtomsFor(short, exact - 1n, rate)).toBeNull();
    expect(unstakeAtomsFor(short, 0n, rate)).toBeNull();
  });
});
