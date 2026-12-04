import { ApiError } from "./api";

export type ProofKind = "setup" | "latch" | "unlatch" | "settle" | "returned";

export interface ProofEntryJson {
  wallet: string;
  signature: string;
  kind: ProofKind;
  time: number | null;
  lamports: string;
}

export interface ProofJson {
  wallets: string[];
  latchedWallets: number;
  latchedLamports: string;
  lockedValueMicroUsd: string;
  earnedMicroUsd: string;
  latches: number;
  unlatches: number;
  settlements: number;
  totalsComplete: boolean;
  recent: ProofEntryJson[];
  updatedAt: number;
}

export async function fetchProof(signal?: AbortSignal): Promise<ProofJson> {
  const response = await fetch("/api/proof", { signal });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error ?? "Request failed", response.status);
  return data as ProofJson;
}

const LABELS: Record<ProofKind, string> = {
  setup: "Account set up",
  latch: "Latched",
  unlatch: "Unlatched",
  settle: "Settled",
  returned: "SOL returned",
};

// SOL to three places, without trailing zeros: 0.2, 0.198, 1.
export function solAmount(lamports: bigint | string): string {
  const thousandths = BigInt(lamports) / 1_000_000n;
  const whole = thousandths / 1_000n;
  const fraction = (thousandths % 1_000n).toString().padStart(3, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : `${whole}`;
}

// Plain words for one step, with the amount where it means something to a reader.
export function proofLabel(entry: Pick<ProofEntryJson, "kind" | "lamports">): string {
  const label = LABELS[entry.kind];
  if (entry.kind !== "latch" && entry.kind !== "unlatch") return label;
  if (BigInt(entry.lamports) < 1_000_000n) return label;
  return `${label} ${solAmount(entry.lamports)} SOL`;
}

export function countLabel(count: number, one: string, many: string, complete: boolean): string {
  return `${complete ? "" : "at least "}${count} ${count === 1 ? one : many}`;
}

// The wallet that ran the first full latch, unlatch and settle cycle on mainnet with real SOL. The
// server follows it when no list of Latch wallets is configured.
export const DEMO_WALLET = "3WzsSyZ4YaxbbYAZY4serBpuUSjoMp4Hi49cjd5TS3wo";
