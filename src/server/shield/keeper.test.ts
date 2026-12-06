import { describe, expect, it } from "vitest";
import { clampPriority, u32le, u64le } from "./keeper";

describe("compute budget encoding", () => {
  it("writes little-endian integers", () => {
    expect(u32le(400_000)).toEqual([0x80, 0x1a, 0x06, 0x00]);
    expect(u64le(50_000n)).toEqual([0x50, 0xc3, 0, 0, 0, 0, 0, 0]);
  });
});

describe("clampPriority", () => {
  it("caps Helius's estimate and falls back when it is missing", () => {
    expect(clampPriority(12_345.2)).toBe(12_346);
    expect(clampPriority(9_000_000)).toBe(500_000);
    expect(clampPriority(undefined)).toBe(50_000);
    expect(clampPriority(0)).toBe(50_000);
    expect(clampPriority(Number.NaN)).toBe(50_000);
  });
});
