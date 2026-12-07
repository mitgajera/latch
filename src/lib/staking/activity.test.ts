import { describe, expect, it } from "vitest";
import { classifyStakeTransaction, type RawStakeTransaction } from "./activity";

const OWNER = "92SNriFKWWvsrTutgrkXpz6SXxYJpQdJqGGH5KZ3RCYL";
const MINT = "he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A";

const bal = (owner: string, mint: string, amount: string) => ({ mint, owner, uiTokenAmount: { amount, decimals: 9 } });

function tx(pre: ReturnType<typeof bal>[], post: ReturnType<typeof bal>[], err: unknown = null): RawStakeTransaction {
  return { blockTime: 1_800_000_000, transaction: { signatures: ["sig"] }, meta: { err, preTokenBalances: pre, postTokenBalances: post } };
}

describe("classifyStakeTransaction", () => {
  it("calls a rise in the user's token balance a stake, counting from no account before", () => {
    expect(classifyStakeTransaction(tx([], [bal(OWNER, MINT, "9800000")]), OWNER, MINT, "hSOL")).toEqual({
      signature: "sig",
      kind: "staked",
      time: 1_800_000_000,
      symbol: "hSOL",
      tokenAmount: 9_800_000n,
      decimals: 9,
      ok: true,
    });
  });

  it("calls a fall an unstake, with the amount that left", () => {
    const entry = classifyStakeTransaction(tx([bal(OWNER, MINT, "9800000")], [bal(OWNER, MINT, "800000")]), OWNER, MINT, "hSOL");
    expect(entry?.kind).toBe("unstaked");
    expect(entry?.tokenAmount).toBe(9_000_000n);
  });

  it("ignores other owners, other mints, failed transactions and no change", () => {
    const other = "SysvarRent111111111111111111111111111111111";
    expect(classifyStakeTransaction(tx([], [bal(other, MINT, "5")]), OWNER, MINT, "hSOL")).toBeNull();
    expect(classifyStakeTransaction(tx([], [bal(OWNER, other, "5")]), OWNER, MINT, "hSOL")).toBeNull();
    expect(classifyStakeTransaction(tx([], [bal(OWNER, MINT, "5")], { InstructionError: [0, "x"] }), OWNER, MINT, "hSOL")).toBeNull();
    expect(classifyStakeTransaction(tx([bal(OWNER, MINT, "5")], [bal(OWNER, MINT, "5")]), OWNER, MINT, "hSOL")).toBeNull();
  });
});
