import { describe, expect, it } from "vitest";
import type { ActivityEntry } from "@/app/app/activity/activity-api";
import { countAutopilot, hasCounts, summarizeHistory } from "./history-summary";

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

  it("counts unlatches when the matching latch is older than what was read", () => {
    const summary = summarizeHistory([entry("returned", "-1", 300), entry("unlatch", "-2000000000", 200)]);
    expect(summary).toEqual({ latches: 0, unlatches: 1, latchedLamports: 0n, firstLatchAt: null });
    expect(hasCounts(summary)).toBe(true);
  });
});

describe("hasCounts", () => {
  it("is false only when both counts are zero", () => {
    const base = { latchedLamports: 0n, firstLatchAt: null };
    expect(hasCounts({ ...base, latches: 0, unlatches: 0 })).toBe(false);
    expect(hasCounts({ ...base, latches: 1, unlatches: 0 })).toBe(true);
    expect(hasCounts({ ...base, latches: 0, unlatches: 2 })).toBe(true);
  });
});

describe("countAutopilot", () => {
  const row = (kind: ActivityEntry["kind"], byAutopilot: boolean, time: number | null, ok = true): ActivityEntry => ({
    signature: "s",
    kind,
    time,
    lamports: "0",
    ok,
    byAutopilot,
  });

  it("counts only the latches and unlatches autopilot signed that went through, and its newest time", () => {
    const counts = countAutopilot([
      row("latch", true, 100),
      row("unlatch", true, 300),
      row("latch", false, 400),
      row("latch", true, 500, false),
      row("autopilot-on", false, 600),
    ]);
    expect(counts).toEqual({ latches: 1, unlatches: 1, lastAt: 300 });
  });

  it("gives zero and no time for a history without autopilot", () => {
    expect(countAutopilot([row("latch", false, 1)])).toEqual({ latches: 0, unlatches: 0, lastAt: null });
  });
});
