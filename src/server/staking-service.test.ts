import { describe, expect, it } from "vitest";
import { MIN_STAKE_LAMPORTS, STAKE_RESERVE_LAMPORTS, checkStakeAmount, stakeableLamports } from "./staking-service";

const rate = { totalLamports: 13n, poolTokenSupply: 10n };
const state = (over: Partial<Parameters<typeof checkStakeAmount>[2]> = {}) => ({
  walletLamports: 1_000_000_000n,
  jitoAtoms: 500_000_000n,
  rate,
  hasWrappedSolAccount: true,
  ...over,
});

describe("checkStakeAmount", () => {
  it("lets the wallet stake everything but the reserve", () => {
    expect(stakeableLamports(1_000_000_000n)).toBe(1_000_000_000n - STAKE_RESERVE_LAMPORTS);
    expect(stakeableLamports(STAKE_RESERVE_LAMPORTS)).toBe(0n);
    expect(() => checkStakeAmount("stake", 1_000_000_000n - STAKE_RESERVE_LAMPORTS, state())).not.toThrow();
    expect(() => checkStakeAmount("stake", 1_000_000_000n - STAKE_RESERVE_LAMPORTS + 1n, state())).toThrow(/at most/);
    expect(() => checkStakeAmount("stake", MIN_STAKE_LAMPORTS, state({ walletLamports: STAKE_RESERVE_LAMPORTS }))).toThrow(/nothing to stake/);
    expect(() => checkStakeAmount("stake", MIN_STAKE_LAMPORTS - 1n, state())).toThrow(/at least/);
  });

  it("lets the wallet unstake what it holds, if worth the fees and the wallet can pay them", () => {
    expect(() => checkStakeAmount("unstake", 500_000_000n, state())).not.toThrow();
    expect(() => checkStakeAmount("unstake", 500_000_001n, state())).toThrow(/more than you have staked/);
    expect(() => checkStakeAmount("unstake", 100n, state())).toThrow(/at least/);
    expect(() => checkStakeAmount("unstake", 500_000_000n, state({ walletLamports: 0n }))).toThrow(/Add at least/);
    // Without a wrapped SOL account, its rent is paid up front too.
    expect(() => checkStakeAmount("unstake", 500_000_000n, state({ walletLamports: 200_000n, hasWrappedSolAccount: false }))).toThrow(/Add at least/);
    expect(() => checkStakeAmount("unstake", 500_000_000n, state({ walletLamports: 200_000n }))).not.toThrow();
  });
});
