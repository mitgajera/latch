import { describe, expect, it } from "vitest";
import { dailyLine, reserveSol, riskLine, solscanTx } from "./flow-copy";

describe("dailyLine", () => {
  it("shows earnings as earning", () => {
    expect(dailyLine("1250000")).toEqual({ label: "Earning per day", value: "about $1.25 a day" });
  });

  it("is honest about a cost", () => {
    expect(dailyLine("-420000")).toEqual({ label: "Costing per day", value: "about $0.42 a day" });
  });

  it("treats zero as earning nothing", () => {
    expect(dailyLine("0")).toEqual({ label: "Earning per day", value: "about $0.00 a day" });
  });
});

describe("riskLine", () => {
  it("names the price when there is one", () => {
    expect(riskLine("412500000", "Very safe")).toBe("Only if SOL passes $413");
  });

  it("falls back to the safety text without a usable price", () => {
    expect(riskLine(null, "Very safe")).toBe("Very safe");
    expect(riskLine("0", "Watch")).toBe("Watch");
  });
});

describe("reserveSol", () => {
  it("is null when nothing is held back", () => {
    expect(reserveSol("0")).toBeNull();
  });

  it("shows three decimals", () => {
    expect(reserveSol("12345678")).toBe("about 0.012 SOL");
  });
});

describe("solscanTx", () => {
  it("links the transaction", () => {
    expect(solscanTx("abc")).toBe("https://solscan.io/tx/abc");
  });
});
