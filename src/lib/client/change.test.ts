import { describe, expect, it } from "vitest";
import { change24hBps, changeDirection, formatChange } from "./change";

const day = (then: number, latest = then) => [...Array(30).fill(1), then, ...Array(23).fill(1), latest];

describe("change24hBps", () => {
  it("compares the live price with the close 24 candles before the latest", () => {
    expect(change24hBps(day(100), "101800000")).toBe(180);
    expect(change24hBps(day(100), "97600000")).toBe(-240);
  });

  it("needs a full day of history", () => {
    expect(change24hBps(Array(24).fill(100), "101000000")).toBeNull();
    expect(change24hBps([...Array(24).fill(100), 100], "101000000")).toBe(100);
  });

  it("returns null without a usable price", () => {
    expect(change24hBps(day(100), null)).toBeNull();
    expect(change24hBps(day(100), "0")).toBeNull();
    expect(change24hBps(day(0), "101000000")).toBeNull();
    expect(change24hBps(day(Number.NaN), "101000000")).toBeNull();
  });
});

describe("formatChange", () => {
  it("shows a sign and one decimal place", () => {
    expect(formatChange(180)).toBe("+1.8%");
    expect(formatChange(-240)).toBe("−2.4%");
    expect(formatChange(1234)).toBe("+12.3%");
  });

  it("reads a tiny move as flat", () => {
    expect(formatChange(4)).toBe("0.0%");
    expect(formatChange(-4)).toBe("0.0%");
  });
});

describe("changeDirection", () => {
  it("follows the rounded number, so a tiny move is flat", () => {
    expect(changeDirection(180)).toBe("up");
    expect(changeDirection(-240)).toBe("down");
    expect(changeDirection(3)).toBe("flat");
    expect(changeDirection(-4)).toBe("flat");
    expect(changeDirection(5)).toBe("up");
  });
});

describe("half-way moves", () => {
  it("round the same size up and down, so the signed and unsigned readings match", () => {
    expect(formatChange(-25)).toBe("\u22120.3%");
    expect(formatChange(25)).toBe("+0.3%");
    expect(formatChange(Math.abs(-25)).replace("+", "")).toBe(formatChange(-25).replace("\u2212", ""));
    expect(changeDirection(-5)).toBe("down");
    expect(formatChange(-5)).toBe("\u22120.1%");
  });
});
