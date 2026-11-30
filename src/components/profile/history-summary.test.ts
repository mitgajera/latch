import { describe, expect, it } from "vitest";
import type { ActivityEntry } from "@/app/app/activity/activity-api";
import { summarizeHistory } from "./history-summary";

let n = 0;
function entry(kind: ActivityEntry["kind"], lamports: string, time: number | null, ok = true): ActivityEntry {
  n += 1;
  return { signature: `sig${n}`, kind, lamports, time, ok };
}

describe("summarizeHistory", () => {
  it("is empty with no entries", () => {
    expect(summarizeHistory([])).toEqual({ latches: 0, unlatches: 0, latchedLamports: 0n, firstLatchAt: null });
  });

  it("adds up latches and counts unlatches, newest first input", () => {
    const summary = summarizeHistory([
      entry("returned", "-50000000", 400),
      entry("unlatch", "-2000000000", 300),
      entry("latch", "1500000000", 200),
      entry("latch", "2000000000", 100),
      entry("setup", "0", 50),
    ]);
    expect(summary).toEqual({ latches: 2, unlatches: 1, latchedLamports: 3_500_000_000n, firstLatchAt: 100 });
  });

  it("skips transactions that did not go through", () => {
    const summary = summarizeHistory([entry("latch", "9000000000", 10, false), entry("unlatch", "-1", 20, false)]);
    expect(summary).toEqual({ latches: 0, unlatches: 0, latchedLamports: 0n, firstLatchAt: null });
  });

  it("keeps the earliest dated latch when some have no date", () => {
    const summary = summarizeHistory([entry("latch", "1", null), entry("latch", "1", 500), entry("latch", "1", 900)]);
    expect(summary.firstLatchAt).toBe(500);
    expect(summary.latches).toBe(3);
  });
});
