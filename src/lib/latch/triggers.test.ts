import { describe, expect, it } from "vitest";
import { EARN_MIN_HOLD_MS, MIN_HOLD_MS, belowPercent, earnCalm, earnTriggered, levelBelow, oddsCalm, oddsTriggered, priceTriggered, recentYearly, shouldRelease } from "./triggers";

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

describe("Earn Autopilot rules", () => {
  const H = 3600;
  const now = 1_800_000_000;
  const hours = (values: number[]) => values.map((yearlyPercent, i) => ({ timestamp: now - (values.length - 1 - i) * H, yearlyPercent }));
  it("averages the last three settled hours", () => {
    expect(recentYearly(hours([2, 9, 12, 15]), now)).toBe(12);
  });
  it("needs a full, fresh, unbroken window", () => {
    expect(recentYearly(hours([12, 15]), now)).toBeNull();
    expect(recentYearly(hours([12, 12, 12]), now + 3 * H)).toBeNull();
    const gappy = hours([12, 12, 12]).map((r, i) => (i === 0 ? { ...r, timestamp: r.timestamp - 2 * H } : r));
    expect(recentYearly(gappy, now)).toBeNull();
  });
  it("latches at the chosen rate and lets go at 4% or less", () => {
    expect(earnTriggered(10, 10)).toBe(true);
    expect(earnTriggered(9.9, 10)).toBe(false);
    expect(earnCalm(4)).toBe(true);
    expect(earnCalm(4.1)).toBe(false);
  });
  it("releases an earning latch only after the minimum hold, or when time is up", () => {
    const lockedAt = 1_800_000_000_000;
    const earn = { kind: "earn" as const, thresholdPercent: 10, maxHours: 168, lockedAt };
    expect(shouldRelease(earn, lockedAt + EARN_MIN_HOLD_MS - 1, 1)).toBe(false);
    expect(shouldRelease(earn, lockedAt + EARN_MIN_HOLD_MS, 1)).toBe(true);
    expect(shouldRelease(earn, lockedAt + EARN_MIN_HOLD_MS, 8)).toBe(false);
    expect(shouldRelease(earn, lockedAt + 168 * 3_600_000, 20)).toBe(true);
  });
});
