import { describe, expect, it } from "vitest";
import { cubicBezier, easeOutExpo, mixSeries, resample, sameValues } from "./motion";

describe("cubicBezier", () => {
  it("starts at 0 and ends at 1", () => {
    expect(easeOutExpo(0)).toBe(0);
    expect(easeOutExpo(1)).toBe(1);
    expect(easeOutExpo(-1)).toBe(0);
    expect(easeOutExpo(2)).toBe(1);
  });

  it("matches the linear curve exactly when the control points lie on the diagonal", () => {
    const linear = cubicBezier(0.25, 0.25, 0.75, 0.75);
    for (const p of [0.1, 0.33, 0.5, 0.9]) expect(linear(p)).toBeCloseTo(p, 5);
  });

  it("front-loads progress like an ease-out and only ever moves forward", () => {
    expect(easeOutExpo(0.2)).toBeGreaterThan(0.5);
    let previous = 0;
    for (let p = 0.05; p <= 1; p += 0.05) {
      const value = easeOutExpo(p);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });
});

describe("resample", () => {
  it("keeps the ends and interpolates between points", () => {
    expect(resample([0, 10], 3)).toEqual([0, 5, 10]);
    expect(resample([0, 10, 20], 5)).toEqual([0, 5, 10, 15, 20]);
  });

  it("returns the same values when the length does not change", () => {
    expect(resample([3, 1, 4], 3)).toEqual([3, 1, 4]);
  });

  it("handles empty and single point series", () => {
    expect(resample([], 3)).toEqual([0, 0, 0]);
    expect(resample([7], 2)).toEqual([7, 7]);
    expect(resample([1, 2], 0)).toEqual([]);
  });
});

describe("mixSeries", () => {
  it("blends point by point when the lengths match", () => {
    expect(mixSeries([0, 10], [10, 20], 0.5)).toEqual([5, 15]);
  });

  it("stretches the start to the new length before blending", () => {
    expect(mixSeries([0, 10], [0, 0, 0], 0)).toEqual([0, 5, 10]);
    expect(mixSeries([0, 10], [0, 0, 0], 1)).toEqual([0, 0, 0]);
  });
});

describe("sameValues", () => {
  it("treats a NaN as equal to itself, so it never reads as a change", () => {
    expect(sameValues([1, Number.NaN], [1, Number.NaN])).toBe(true);
  });

  it("sees a changed value or length", () => {
    expect(sameValues([1, 2], [1, 3])).toBe(false);
    expect(sameValues([1, 2], [1, 2, 3])).toBe(false);
  });
});
