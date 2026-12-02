import { describe, expect, it } from "vitest";
import { stepAmount } from "./amount-step";

describe("stepAmount", () => {
  it("steps SOL by 0.1, or by 1 with shift", () => {
    expect(stepAmount("5", "sol", 1)).toBe("5.1");
    expect(stepAmount("5", "sol", -1)).toBe("4.9");
    expect(stepAmount("5", "sol", 1, true)).toBe("6");
    expect(stepAmount("5.5", "sol", -1, true)).toBe("5");
  });

  it("moves an in-between amount to the next step in that direction", () => {
    expect(stepAmount("4.25", "sol", 1)).toBe("4.3");
    expect(stepAmount("4.25", "sol", -1)).toBe("4.2");
  });

  it("steps dollars by 1, or by 10 with shift", () => {
    expect(stepAmount("500", "usd", 1)).toBe("501");
    expect(stepAmount("500", "usd", -1, true)).toBe("490");
    expect(stepAmount("12.5", "usd", 1)).toBe("13");
  });

  it("never goes below zero and starts from zero when empty or unreadable", () => {
    expect(stepAmount("0", "sol", -1)).toBe("0");
    expect(stepAmount("0.05", "sol", -1)).toBe("0");
    expect(stepAmount("", "sol", 1)).toBe("0.1");
    expect(stepAmount("abc", "usd", 1)).toBe("1");
  });
});
