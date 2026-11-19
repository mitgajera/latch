import { describe, expect, it } from "vitest";
import { quoteStillHolds, type LatchPreview } from "./api";

const shown: LatchPreview["quote"] = {
  depositLamports: "5000000000",
  hedgedLamports: "5000000000",
  unhedgedLamports: "0",
  baseLots: "500",
  worstPriceMicroUsd: "74000000",
  lockedValueMicroUsd: "370000000",
  feeMicroUsd: "150000",
};

describe("quoteStillHolds", () => {
  it("accepts the same quote or a better worst-case price", () => {
    expect(quoteStillHolds(shown, shown)).toBe(true);
    expect(quoteStillHolds(shown, { ...shown, worstPriceMicroUsd: "74500000" })).toBe(true);
  });

  it("refuses a worse price, a smaller lock or a different deposit", () => {
    expect(quoteStillHolds(shown, { ...shown, worstPriceMicroUsd: "73999999" })).toBe(false);
    expect(quoteStillHolds(shown, { ...shown, hedgedLamports: "4900000000" })).toBe(false);
    expect(quoteStillHolds(shown, { ...shown, depositLamports: "5100000000" })).toBe(false);
  });
});
