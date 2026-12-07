import { DISCRIMINANTS } from "@ellipsis-labs/rise";
import { getBase58Encoder } from "@solana/kit";
import { classifyTransaction, type RawTransaction } from "@/lib/phoenix/activity";

// What one real transaction did, in Latch terms, for the public proof page.
export type ProofKind = "setup" | "latch" | "unlatch" | "settle" | "returned";

export interface ProofEntry {
  wallet: string;
  signature: string;
  kind: ProofKind;
  // Seconds since the epoch, or null when the cluster did not record a block time.
  time: number | null;
  // SOL moved into Latch's account on Phoenix (latch) or back out to the wallet (unlatch, settle, return).
  lamports: bigint;
}

// One Latch wallet as read from chain: its open latch (if any) and its recent transactions.
export interface WalletSnapshot {
  wallet: string;
  latched: {
    lamports: bigint;
    entryPriceMicroUsd: bigint;
    earnedMicroUsd: bigint;
  } | null;
  entries: ProofEntry[];
  // False when the wallet has more history than was read, so totals are a floor.
  complete: boolean;
}

export interface ProofSummary {
  wallets: string[];
  latchedWallets: number;
  latchedLamports: bigint;
  // The dollar value held still: each open latch at the price it was locked at.
  lockedValueMicroUsd: bigint;
  // Payments collected so far on open latches, not yet moved to the wallet.
  earnedMicroUsd: bigint;
  latches: number;
  unlatches: number;
  settlements: number;
  totalsComplete: boolean;
  recent: ProofEntry[];
  updatedAt: number;
}

const SWAP_NATIVE_ID: readonly number[] = Array.from(DISCRIMINANTS.SWAP_NATIVE);
export const RECENT_LIMIT = 12;

function startsWith(data: string, id: readonly number[]): boolean {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(getBase58Encoder().encode(data));
  } catch {
    return false;
  }
  return bytes.length >= id.length && id.every((byte, i) => bytes[i] === byte);
}

// The last step after an unlatch: Phoenix sells just enough SOL to clear what is owed and sends the
// rest home. The shared activity reader sees only the withdraw, so the swap is looked for here.
function isSettlement(raw: RawTransaction, phoenixProgram: string): boolean {
  const { message } = raw.transaction;
  const keys = [
    ...message.accountKeys,
    ...(raw.meta?.loadedAddresses?.writable ?? []),
    ...(raw.meta?.loadedAddresses?.readonly ?? []),
  ];
  const all = [...message.instructions, ...(raw.meta?.innerInstructions ?? []).flatMap((inner) => inner.instructions)];
  return all.some((ix) => keys[ix.programIdIndex] === phoenixProgram && startsWith(ix.data, SWAP_NATIVE_ID));
}

// Null for anything that did not go through or is not a Latch step, so the proof only lists real moves.
export function toProofEntry(
  raw: RawTransaction,
  wallet: string,
  phoenixProgram: string,
  traderAccount: string,
): ProofEntry | null {
  const entry = classifyTransaction(raw, phoenixProgram, traderAccount);
  if (!entry.ok) return null;
  let kind: ProofKind;
  if (isSettlement(raw, phoenixProgram)) kind = "settle";
  else if (entry.kind === "other" || entry.kind === "autopilot-on" || entry.kind === "autopilot-off") return null;
  else kind = entry.kind;
  const lamports = entry.lamports < 0n ? -entry.lamports : entry.lamports;
  return { wallet, signature: entry.signature, kind, time: entry.time, lamports };
}

export function aggregateProof(snapshots: readonly WalletSnapshot[], now = Date.now()): ProofSummary {
  let latchedWallets = 0;
  let latchedLamports = 0n;
  let lockedValueMicroUsd = 0n;
  let earnedMicroUsd = 0n;
  let latches = 0;
  let unlatches = 0;
  let settlements = 0;
  const seen = new Set<string>();
  const all: ProofEntry[] = [];

  for (const snapshot of snapshots) {
    if (snapshot.latched && snapshot.latched.lamports > 0n) {
      latchedWallets++;
      latchedLamports += snapshot.latched.lamports;
      lockedValueMicroUsd += (snapshot.latched.lamports * snapshot.latched.entryPriceMicroUsd) / 1_000_000_000n;
      earnedMicroUsd += snapshot.latched.earnedMicroUsd;
    }
    for (const entry of snapshot.entries) {
      // Two Latch wallets can appear in one transaction only in theory, but never count it twice.
      if (seen.has(entry.signature)) continue;
      seen.add(entry.signature);
      all.push(entry);
      if (entry.kind === "latch") latches++;
      else if (entry.kind === "unlatch") unlatches++;
      else if (entry.kind === "settle") settlements++;
    }
  }

  // Newest first; an entry without a block time is the newest kind there is (not yet dated).
  all.sort((a, b) => (b.time ?? Number.MAX_SAFE_INTEGER) - (a.time ?? Number.MAX_SAFE_INTEGER));

  return {
    wallets: snapshots.map((snapshot) => snapshot.wallet),
    latchedWallets,
    latchedLamports,
    lockedValueMicroUsd,
    earnedMicroUsd,
    latches,
    unlatches,
    settlements,
    totalsComplete: snapshots.every((snapshot) => snapshot.complete),
    recent: all.slice(0, RECENT_LIMIT),
    updatedAt: Math.floor(now / 1000),
  };
}
