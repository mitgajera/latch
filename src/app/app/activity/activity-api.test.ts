import { describe, expect, it } from "vitest";
import { dayLabel, groupByDay, matchesFilter, type ActivityEntry, type ActivityKind } from "./activity-api";

const now = new Date(2026, 10, 20, 15, 0);
const at = (days: number, hour = 12) => Math.floor(new Date(2026, 10, 20 - days, hour).getTime() / 1000);
const entry = (kind: ActivityKind, time: number | null, signature = `${kind}-${time}`): ActivityEntry => ({
  signature,
  kind,
  time,
  lamports: "0",
  ok: true,
});

describe("matchesFilter", () => {
  it("shows latches under Latches, and unlatches and returned SOL under Unlatches", () => {
    const kinds: ActivityKind[] = ["setup", "latch", "unlatch", "returned", "other"];
    const pick = (filter: "all" | "latches" | "unlatches") =>
      kinds.filter((kind) => matchesFilter(entry(kind, 0), filter));
    expect(pick("all")).toEqual(kinds);
    expect(pick("latches")).toEqual(["latch"]);
    expect(pick("unlatches")).toEqual(["unlatch", "returned"]);
  });
});

describe("dayLabel", () => {
  it("names today and yesterday, and adds the year only for other years", () => {
    expect(dayLabel(at(0), now)).toBe("Today");
    expect(dayLabel(at(1), now)).toBe("Yesterday");
    expect(dayLabel(at(3), now)).not.toMatch(/2026/);
    expect(dayLabel(at(400), now)).toMatch(/2025/);
    expect(dayLabel(null, now)).toBe("Date unknown");
  });
});

describe("groupByDay", () => {
  it("keeps order and starts a new group each time the day changes", () => {
    const groups = groupByDay([entry("unlatch", at(0, 14)), entry("latch", at(0, 9)), entry("setup", at(5))], now);
    expect(groups.map((g) => [g.day === "Today" ? "Today" : "earlier", g.entries.map((e) => e.kind)])).toEqual([
      ["Today", ["unlatch", "latch"]],
      ["earlier", ["setup"]],
    ]);
  });
});
