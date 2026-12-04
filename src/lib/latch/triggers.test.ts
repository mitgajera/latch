import { describe, expect, it } from "vitest";
import { MIN_HOLD_MS, belowPercent, levelBelow, oddsCalm, oddsTriggered, priceTriggered, shouldRelease } from "./triggers";

describe("levelBelow", () => {
  it("takes the drop off the price and rounds down to the cent", () => {
    expect(levelBelow(67_450_000n, 5)).toBe(64_070_000n);
    expect(levelBelow(100_000_000n, 10)).toBe(90_000_000n);
  });
});

describe("odds rules", () => {
  it("reads the chance of closing below from an at-or-above market", () => {
    expect(belowPercent(57)).toBe(43);
    expect(belowPercent(120)).toBe(0);
  });
  it("triggers at the threshold and calms only well under it", () => {
    expect(oddsTriggered(40, 40)).toBe(true);
    expect(oddsTriggered(39, 40)).toBe(false);
    expect(oddsCalm(30, 40)).toBe(false);
    expect(oddsCalm(25, 40)).toBe(true);
  });
});

describe("priceTriggered", () => {
  it("fires at or under the level, never on a missing price", () => {
    expect(priceTriggered(64_000_000n, 64_070_000n)).toBe(true);
    expect(priceTriggered(64_070_000n, 64_070_000n)).toBe(true);
    expect(priceTriggered(64_080_000n, 64_070_000n)).toBe(false);
    expect(priceTriggered(0n, 64_070_000n)).toBe(false);
  });
});

describe("shouldRelease", () => {
  const lockedAt = 1_800_000_000_000;
  const odds = { kind: "odds" as const, thresholdPercent: 40, maxHours: 24, lockedAt };
  const price = { kind: "price" as const, thresholdPercent: null, maxHours: 6, lockedAt };
  it("lets go when time is up, whatever the market says", () => {
    expect(shouldRelease(odds, lockedAt + 24 * 3_600_000, 90)).toBe(true);
    expect(shouldRelease(price, lockedAt + 6 * 3_600_000, null)).toBe(true);
  });
  it("lets an odds latch go once the market calms, but not before the minimum hold", () => {
    expect(shouldRelease(odds, lockedAt + MIN_HOLD_MS - 1, 10)).toBe(false);
    expect(shouldRelease(odds, lockedAt + MIN_HOLD_MS, 10)).toBe(true);
    expect(shouldRelease(odds, lockedAt + MIN_HOLD_MS, 30)).toBe(false);
  });
  it("keeps holding when the odds cannot be read, and a price latch only on time", () => {
    expect(shouldRelease(odds, lockedAt + MIN_HOLD_MS, null)).toBe(false);
    expect(shouldRelease(price, lockedAt + 3_600_000, 0)).toBe(false);
  });
});
