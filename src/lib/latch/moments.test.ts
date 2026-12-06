import { describe, expect, it } from "vitest";
import { movePercent, priceNear } from "./moments";

const H = 3_600_000;
const points: [number, bigint][] = [
  [0, 100_000_000n],
  [H, 98_000_000n],
  [2 * H, 94_000_000n],
];

describe("priceNear", () => {
  it("takes the nearest hourly point", () => {
    expect(priceNear(points, 0.4 * H)).toBe(100_000_000n);
    expect(priceNear(points, 1.6 * H)).toBe(94_000_000n);
  });
  it("gives nothing when the nearest point is too far away", () => {
    expect(priceNear(points, 10 * H)).toBeNull();
    expect(priceNear([], 0)).toBeNull();
  });
});

describe("movePercent", () => {
  it("reports SOL's move while latched, to one decimal", () => {
    expect(movePercent(points, 0, 2 * H)).toBe(-6);
    expect(movePercent(points, 0, H)).toBe(-2);
  });
  it("is unknown when either end has no price", () => {
    expect(movePercent(points, 0, 9 * H)).toBeNull();
  });
});
