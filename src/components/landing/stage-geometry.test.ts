import { describe, expect, it } from "vitest";
import { MIN_READOUT_GAP, buildStage, readoutTops } from "./stage-geometry";

describe("buildStage", () => {
  it("needs a latch point with market after it", () => {
    expect(buildStage([100], 0)).toBeNull();
    expect(buildStage([100, 90], 1)).toBeNull();
    expect(buildStage([100, 90], -1)).toBeNull();
  });

  it("starts the flat line on the market line and runs it to the right edge", () => {
    const stage = buildStage([100, 120, 90, 80], 1);
    expect(stage).not.toBeNull();
    const [, latchY] = stage!.before.split(" L").at(-1)!.split(" ").map(Number);
    expect(stage!.held).toBe(`M${(1000 / 3).toFixed(2)} ${latchY.toFixed(2)} L1000 ${latchY.toFixed(2)}`);
    expect(stage!.after.startsWith(`M${(1000 / 3).toFixed(2)} ${latchY.toFixed(2)}`)).toBe(true);
    expect(stage!.latchX).toBeCloseTo(1 / 3);
    // The high sits above the later fall.
    expect(stage!.heldY).toBeLessThan(stage!.endY);
  });

  it("thins long series but keeps the latch value", () => {
    const market = Array.from({ length: 1000 }, (_, i) => 100 + Math.sin(i / 20) * 10);
    const stage = buildStage(market, 500)!;
    expect(stage.after.split(" L").length + stage.before.split(" L").length - 1).toBe(240);
    const [, latchY] = stage.before.split(" L").at(-1)!.split(" ").map(Number);
    expect(stage.held.endsWith(`L1000 ${latchY.toFixed(2)}`)).toBe(true);
  });
});

describe("readoutTops", () => {
  it("leaves readouts that are far apart where their lines end", () => {
    expect(readoutTops(0.2, 0.7)).toEqual({ held: 20, market: 70 });
  });

  it("pushes close readouts apart, keeping their order", () => {
    const { held, market } = readoutTops(0.5, 0.52);
    expect(market - held).toBeCloseTo(MIN_READOUT_GAP);
    const flipped = readoutTops(0.52, 0.5);
    expect(flipped.held - flipped.market).toBeCloseTo(MIN_READOUT_GAP);
  });

  it("keeps the gap when the pair sits at an edge", () => {
    const { held, market } = readoutTops(0.02, 0.04);
    expect(held).toBeGreaterThanOrEqual(12);
    expect(market - held).toBeCloseTo(MIN_READOUT_GAP);
  });
});
