import type { ActivityEntry } from "@/app/app/activity/activity-api";

export interface HistorySummary {
  latches: number;
  unlatches: number;
  // SOL moved into the account by every latch that went through, added up over time.
  latchedLamports: bigint;
  // Seconds since the epoch of the earliest dated latch, or null when none has a date.
  firstLatchAt: number | null;
}

// Counts only transactions that went through. Returned reserves are not separate unlatches.
export function summarizeHistory(entries: readonly ActivityEntry[]): HistorySummary {
  let latches = 0;
  let unlatches = 0;
  let latchedLamports = 0n;
  let firstLatchAt: number | null = null;
  for (const entry of entries) {
    if (!entry.ok) continue;
    if (entry.kind === "latch") {
      latches += 1;
      const moved = BigInt(entry.lamports ?? 0);
      if (moved > 0n) latchedLamports += moved;
      if (entry.time !== null && (firstLatchAt === null || entry.time < firstLatchAt)) firstLatchAt = entry.time;
    } else if (entry.kind === "unlatch") {
      unlatches += 1;
    }
  }
  return { latches, unlatches, latchedLamports, firstLatchAt };
}

// Counts are worth showing when either is non-zero: a partial history can hold an unlatch
// whose latch is older than what was read.
export function hasCounts(summary: HistorySummary): boolean {
  return summary.latches > 0 || summary.unlatches > 0;
}
