import { describe, expect, it } from "vitest";
import { feePercent, momentsPhrase } from "./backtest";

describe("momentsPhrase", () => {
  it("counts each kind of announcement in plain words", () => {
    expect(momentsPhrase([{ kind: "rates" }, { kind: "inflation" }, { kind: "inflation" }])).toBe(
      "the last 1 rate decision and 2 inflation reports",
    );
    expect(momentsPhrase([{ kind: "rates" }, { kind: "rates" }])).toBe("the last 2 rate decisions");
    expect(momentsPhrase([{ kind: "inflation" }, { kind: "inflation" }])).toBe("the last 2 inflation reports");
  });

  it("speaks of a single announcement without a count", () => {
    expect(momentsPhrase([{ kind: "rates" }])).toBe("the last rate decision");
    expect(momentsPhrase([{ kind: "inflation" }])).toBe("the last inflation report");
  });
});

describe("feePercent", () => {
  it("shows basis points as a percent", () => {
    expect(feePercent(5n)).toBe("0.05%");
    expect(feePercent("12")).toBe("0.12%");
    expect(feePercent(150n)).toBe("1.50%");
  });
});
