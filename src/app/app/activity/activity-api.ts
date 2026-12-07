import { ApiError } from "@/lib/client/api";

export type ActivityKind =
  | "setup"
  | "latch"
  | "unlatch"
  | "returned"
  | "autopilot-on"
  | "autopilot-off"
  | "staked"
  | "unstaked"
  | "other";

export interface ActivityEntry {
  signature: string;
  kind: ActivityKind;
  time: number | null;
  // Absent on stake rows, which carry the token amount instead.
  lamports?: string;
  ok: boolean;
  byAutopilot?: boolean;
  symbol?: string;
  tokenAmount?: string;
  decimals?: number;
}

export interface ActivityPage {
  entries: ActivityEntry[];
  nextBefore: string | null;
}

export type ActivityFilter = "all" | "latches" | "unlatches";

export async function fetchActivity(authority: string, before: string | null, signal?: AbortSignal): Promise<ActivityPage> {
  const response = await fetch("/api/activity", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(before ? { authority, before } : { authority }),
    signal,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error ?? "Request failed", response.status);
  return data as ActivityPage;
}

export function matchesFilter(entry: ActivityEntry, filter: ActivityFilter): boolean {
  if (filter === "latches") return entry.kind === "latch";
  if (filter === "unlatches") return entry.kind === "unlatch" || entry.kind === "returned";
  return true;
}

const LABELS: Record<ActivityKind, string> = {
  setup: "Account set up",
  latch: "Latched",
  unlatch: "Unlatched",
  returned: "SOL returned",
  "autopilot-on": "Autopilot on",
  "autopilot-off": "Autopilot off",
  staked: "Staked",
  unstaked: "Unstaked",
  other: "Account update",
};

export function labelOf(entry: Pick<ActivityEntry, "kind" | "byAutopilot">): string {
  if (entry.byAutopilot && entry.kind === "latch") return "Latched by autopilot";
  if (entry.byAutopilot && entry.kind === "unlatch") return "Unlatched by autopilot";
  return LABELS[entry.kind];
}

// Groups entries by local calendar day, newest first, keeping each day's order.
export function groupByDay(entries: ActivityEntry[], now = new Date()): { day: string; entries: ActivityEntry[] }[] {
  const groups: { day: string; entries: ActivityEntry[] }[] = [];
  for (const entry of entries) {
    const day = dayLabel(entry.time, now);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.entries.push(entry);
    else groups.push({ day, entries: [entry] });
  }
  return groups;
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function dayLabel(time: number | null, now = new Date()): string {
  if (time === null) return "Date unknown";
  const date = new Date(time * 1000);
  if (sameDay(date, now)) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

export function timeLabel(time: number | null): string {
  if (time === null) return "";
  return new Date(time * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}
