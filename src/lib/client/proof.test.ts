import { describe, expect, it } from "vitest";
import { countLabel, proofLabel, solAmount } from "./proof";

describe("solAmount", () => {
  it("shows up to three places without trailing zeros", () => {
    expect(solAmount("200203200")).toBe("0.2");
    expect(solAmount(198_274_846n)).toBe("0.198");
    expect(solAmount("1000000000")).toBe("1");
    expect(solAmount("12345000000")).toBe("12.345");
  });
});

describe("proofLabel", () => {
  it("says what happened in plain words, with the SOL for latches and unlatches", () => {
    expect(proofLabel({ kind: "latch", lamports: "200203200" })).toBe("Latched 0.2 SOL");
    expect(proofLabel({ kind: "unlatch", lamports: "198274846" })).toBe("Unlatched 0.198 SOL");
    expect(proofLabel({ kind: "settle", lamports: "1725154" })).toBe("Settled");
    expect(proofLabel({ kind: "setup", lamports: "27879040" })).toBe("Account set up");
  });

  it("leaves out an amount too small to show", () => {
    expect(proofLabel({ kind: "unlatch", lamports: "999999" })).toBe("Unlatched");
  });
});

describe("countLabel", () => {
  it("picks the singular or plural and marks a floor", () => {
    expect(countLabel(1, "latch", "latches", true)).toBe("1 latch");
    expect(countLabel(3, "latch", "latches", false)).toBe("at least 3 latches");
  });
});
