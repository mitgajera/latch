const LAMPORTS_PER_SOL = 1_000_000_000n;

const MICRO_USD_PER_CENT = 10_000n;

// Under one cent either way, the two outcomes show as the same amount.
const SAME_WITHIN_MICRO_USD = MICRO_USD_PER_CENT;

function toCents(microUsd: bigint): bigint {
  return (microUsd / MICRO_USD_PER_CENT) * MICRO_USD_PER_CENT;
}

export interface Replay {
  /** What latching at the earlier price would hold now, before fees and earnings. */
  latchedMicroUsd: bigint;
  /** What the same SOL is worth at today's price. */
  notLatchedMicroUsd: bigint;
  /** Positive when latching would have kept more. */
  differenceMicroUsd: bigint;
  outcome: "latch" | "hold" | "same";
  /** SOL price change from then to now, in basis points. */
  changeBps: bigint;
}

export function replayLatch(lamports: bigint, thenMicroUsd: bigint, nowMicroUsd: bigint): Replay {
  if (lamports < 0n) throw new RangeError("lamports must not be negative");
  if (thenMicroUsd <= 0n || nowMicroUsd <= 0n) throw new RangeError("prices must be positive");
  // Whole cents, so the difference always matches the two amounts shown beside it.
  const latchedMicroUsd = toCents((lamports * thenMicroUsd) / LAMPORTS_PER_SOL);
  const notLatchedMicroUsd = toCents((lamports * nowMicroUsd) / LAMPORTS_PER_SOL);
  const differenceMicroUsd = latchedMicroUsd - notLatchedMicroUsd;
  const outcome =
    differenceMicroUsd >= SAME_WITHIN_MICRO_USD ? "latch" : differenceMicroUsd <= -SAME_WITHIN_MICRO_USD ? "hold" : "same";
  return {
    latchedMicroUsd,
    notLatchedMicroUsd,
    differenceMicroUsd,
    outcome,
    changeBps: ((nowMicroUsd - thenMicroUsd) * 10_000n) / thenMicroUsd,
  };
}

// Index of the first point at or after `atMs`, or the last point when every point is earlier.
export function pointIndexAt(points: readonly (readonly [number, unknown])[], atMs: number): number {
  if (points.length === 0) return -1;
  const index = points.findIndex(([time]) => time >= atMs);
  return index === -1 ? points.length - 1 : index;
}

// Local calendar day as yyyy-mm-dd, the format a date input uses.
export function localDay(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Start of a yyyy-mm-dd day in local time, or null when the text is not a real date.
export function localDayStart(day: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const [year, month, date] = match.slice(1).map(Number);
  const start = new Date(year, month - 1, date);
  if (start.getFullYear() !== year || start.getMonth() !== month - 1 || start.getDate() !== date) return null;
  return start.getTime();
}
