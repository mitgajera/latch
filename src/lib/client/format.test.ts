import { describe, expect, it } from "vitest";
import {
  lamportsToSolInput,
  lamportsToUsd,
  microToUsdInput,
  multiple,
  sol,
  solToLamports,
  usd,
  usdCompact,
  usdToLamports,
  usdToMicro,
} from "./format";

describe("usdCompact", () => {
  it("stays exact below $10,000", () => {
    expect(usdCompact(9_999_990_000n)).toBe("$9,999.99");
    expect(usdCompact(1_240_000_000n)).toBe("$1,240.00");
  });

  it("goes compact at $10,000 and above, rounding down to three digits", () => {
    expect(usdCompact(10_000_000_000n)).toBe("$10K");
    expect(usdCompact(12_499_000_000n)).toBe("$12.4K");
    expect(usdCompact(124_900_000_000n)).toBe("$124K");
    expect(usdCompact(1_250_000_000_000n)).toBe("$1.25M");
    expect(usdCompact(-12_400_000_000n)).toBe("-$12.4K");
  });
});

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

describe("usdToMicro", () => {
  it("parses dollars and cents exactly", () => {
    expect(usdToMicro("500")).toBe(500_000_000n);
    expect(usdToMicro(" 12.34 ")).toBe(12_340_000n);
    expect(usdToMicro("0.01")).toBe(10_000n);
    expect(usdToMicro("7.5")).toBe(7_500_000n);
    expect(usdToMicro("3.")).toBe(3_000_000n);
    expect(usdToMicro("$500")).toBe(500_000_000n);
  });

  it("accepts a leading dot", () => {
    expect(usdToMicro(".5")).toBe(500_000n);
    expect(usdToMicro("$.99")).toBe(990_000n);
  });

  it("accepts correct thousands commas only", () => {
    expect(usdToMicro("1,234.56")).toBe(1_234_560_000n);
    expect(usdToMicro("$12,345,678")).toBe(12_345_678_000_000n);
    for (const bad of ["1,5", "12,34", "1,2345", ",500", "500,", "1,,000", "1234,567"]) {
      expect(usdToMicro(bad)).toBeNull();
    }
  });

  it("rejects too many decimals", () => {
    expect(usdToMicro("1.234")).toBeNull();
    expect(usdToMicro(".001")).toBeNull();
  });

  it("rejects negatives, empty and anything that is not a plain amount", () => {
    for (const bad of ["", " ", ".", "$", "$.", "-1", "-$1", "$-1", "+1", "1e3", "abc", "1.2.3", "$ 5", "5$"]) {
      expect(usdToMicro(bad)).toBeNull();
    }
  });

  it("rejects absurdly large amounts", () => {
    expect(usdToMicro("999999999999")).toBe(999_999_999_999_000_000n);
    expect(usdToMicro("1000000000000")).toBeNull();
  });
});

describe("dollar and SOL conversion", () => {
  it("converts dollars to lamports, rounded down", () => {
    expect(usdToLamports(500_000_000n, 74_400_000n)).toBe(6_720_430_107n);
    expect(usdToLamports(1n, 3n)).toBe(333_333_333n);
    expect(usdToLamports(500_000_000n, 0n)).toBeNull();
  });

  it("converts lamports to dollars, rounded down", () => {
    expect(lamportsToUsd(6_720_430_107n, 74_400_000n)).toBe(499_999_999n);
    expect(lamportsToUsd(5_000_000_000n, 150_000_000n)).toBe(750_000_000n);
  });

  it("writes editable inputs", () => {
    expect(microToUsdInput(499_999_999n)).toBe("499.99");
    expect(microToUsdInput(750_000_000n)).toBe("750");
    expect(microToUsdInput(1_050_000n)).toBe("1.05");
    expect(microToUsdInput(-5n)).toBe("0");
    expect(lamportsToSolInput(6_720_430_107n)).toBe("6.720430107");
    expect(lamportsToSolInput(5_000_000_000n)).toBe("5");
    expect(lamportsToSolInput(2_500_000_000n)).toBe("2.5");
    expect(solToLamports(lamportsToSolInput(6_720_430_107n))).toBe(6_720_430_107n);
  });
});

describe("multiple", () => {
  it("formats a ratio to one decimal", () => {
    expect(multiple(338_000_000n, 74_890_000n)).toBe("4.5×");
    expect(multiple(1n, 0n)).toBe("");
  });
});
