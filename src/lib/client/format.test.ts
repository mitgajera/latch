import { describe, expect, it } from "vitest";
import { multiple, sol, solToLamports, usd } from "./format";

describe("usd", () => {
  it("formats micro-USD with cents and thousands", () => {
    expect(usd(372_580_000n)).toBe("$372.58");
    expect(usd("1018400000")).toBe("$1,018.40");
    expect(usd(5_000n)).toBe("$0.01");
    expect(usd(0n)).toBe("$0.00");
  });

  it("shows signs when asked and for negatives", () => {
    expect(usd(420_000n, { sign: true })).toBe("+$0.42");
    expect(usd(-40_000n, { sign: true })).toBe("-$0.04");
    expect(usd(0n, { sign: true })).toBe("$0.00");
  });

  it("drops the sign when the value rounds to zero", () => {
    expect(usd(-4_000n)).toBe("$0.00");
    expect(usd(4_000n, { sign: true })).toBe("$0.00");
    expect(usd(-400_000n, { cents: false })).toBe("$0");
  });

  it("rounds to whole dollars without cents", () => {
    expect(usd(338_570_881n, { cents: false })).toBe("$339");
    expect(usd(2_410_000_000_000n, { cents: false })).toBe("$2,410,000");
  });
});

describe("sol", () => {
  it("truncates to the requested decimals", () => {
    expect(sol(5_000_000_000n)).toBe("5.00");
    expect(sol("4996011125")).toBe("4.99");
    expect(sol(1_234_567_890_000n, 4)).toBe("1,234.5678");
    expect(sol(7n, 0)).toBe("0");
  });
});

describe("solToLamports", () => {
  it("parses user input exactly", () => {
    expect(solToLamports("5")).toBe(5_000_000_000n);
    expect(solToLamports(" 2.4 ")).toBe(2_400_000_000n);
    expect(solToLamports("0.000000001")).toBe(1n);
    expect(solToLamports("1.")).toBe(1_000_000_000n);
    expect(solToLamports(".5")).toBe(500_000_000n);
  });

  it("rejects anything that is not a plain amount", () => {
    for (const bad of ["", ".", "-1", "1e3", "abc", "1.0000000001", "1,5"]) {
      expect(solToLamports(bad)).toBeNull();
    }
  });
});

describe("multiple", () => {
  it("formats a ratio to one decimal", () => {
    expect(multiple(338_000_000n, 74_890_000n)).toBe("4.5×");
    expect(multiple(1n, 0n)).toBe("");
  });
});
