import type { Authority } from "@ellipsis-labs/rise";
import { autopilotActive, readDelegation } from "@/lib/phoenix/delegation";
import { accountSummary, latchTransaction, marketSummary, phoenixContext, unlatchTransaction } from "@/server/latch-service";
import { AutopilotOff, broadcast, keeperConfigured, keeperLanding, keeperLatch, keeperSigner, keeperUnlatch } from "./keeper";
import { signAndSend, type SignerConfig } from "./privy-signer";
import { signerOn, traderAccountOf } from "./shield-service";

// The two ways Latch can act for a wallet while its owner is away:
// - "privy": a Latch email wallet with Latch's policy-limited Privy signer (Latch deposits and withdraws
//   inside the same transactions the user would sign);
// - "delegated": any wallet that appointed Latch's automation key as its Phoenix position authority.
//   The SOL already sits in the owner's Phoenix account; the key only opens and closes the latch and
//   can never withdraw.

export type Signing = "privy" | "delegated";

export async function automationFor(authority: Authority, embedded: boolean, signer: SignerConfig | null): Promise<Signing | null> {
  if (embedded && signer) {
    try {
      if (await signerOn(signer, authority, await traderAccountOf(authority))) return "privy";
    } catch {
      // Not set up on Phoenix yet.
    }
  }
  if (keeperConfigured()) {
    const keeper = await keeperSigner();
    const delegation = await readDelegation(phoenixContext().ctx, authority);
    if (autopilotActive(delegation, keeper.address)) return "delegated";
  }
  return null;
}

// Whether the wallet is in the state an automatic latch expects: nothing latched, and for autopilot,
// enough SOL waiting in the owner's own Phoenix account.
export async function readyToLatch(signing: Signing, authority: Authority, lamports?: bigint): Promise<{ ok: true } | { ok: false; reason: string }> {
  const summary = await accountSummary(authority);
  if (summary.status === "latched") return { ok: false, reason: "You latched yourself first, so it left things as they were." };
  if (signing === "privy" || summary.status === "settling") {
    return summary.status === "cash" || summary.status === "empty"
      ? { ok: true }
      : { ok: false, reason: "Your last unlatch still has a step left, so nothing was done. Finish it in the app." };
  }
  if (summary.status !== "reserve") return { ok: false, reason: "There is no SOL ready in your Phoenix account for autopilot, so nothing was done." };
  if (lamports !== undefined && BigInt(summary.reserveLamports) < lamports) {
    return { ok: false, reason: "Less SOL is ready in autopilot than this would protect. Add SOL or pick a smaller amount." };
  }
  return { ok: true };
}

// A send recorded before it went out. Autopilot transactions have no idempotency key, so a retry first
// settles what the previous one did.
export interface Pending {
  signature: string | null;
  validHeight: bigint | null;
}

export type Latched =
  | { signature: string; hedgedLamports: bigint }
  | { adopted: string; hedgedLamports: bigint }
  | { wait: true }
  | { reason: string };

// What a recorded autopilot send did: it latched (adopt it), may still land (wait), or never will.
export async function settlePending(authority: Authority, pending: Pending): Promise<Latched | null> {
  if (!pending.signature || pending.validHeight === null) return null;
  const landed = await keeperLanding(pending.signature, pending.validHeight);
  if (landed === "pending") return { wait: true };
  if (landed === "confirmed") {
    const summary = await accountSummary(authority);
    if (summary.status === "latched") return { adopted: pending.signature, hedgedLamports: BigInt(summary.shortLamports) };
  }
  return null;
}

// One automatic latch. `key` makes a Privy send idempotent. An autopilot send is recorded through
// `record` before it goes out, so a retry can settle it instead of sending a second latch.
export async function autoLatch(
  signing: Signing,
  signer: SignerConfig | null,
  authority: Authority,
  lamports: bigint,
  key: string,
  record: (signature: string, validHeight: bigint) => Promise<void>,
): Promise<Latched> {
  if (signing === "delegated") {
    const tx = await keeperLatch(authority, lamports);
    await record(tx.signature, tx.lastValidBlockHeight);
    // A failed send is settled on the next check from the recorded signature.
    await broadcast(tx).catch((error) => console.error("autopilot broadcast failed", error));
    return { signature: tx.signature, hedgedLamports: tx.hedgedLamports };
  }
  if (!signer) return { reason: "Automatic protection is not available right now." };
  const walletId = await signerOn(signer, authority, await traderAccountOf(authority));
  if (!walletId) return { reason: "Event Shield was turned off for this wallet, so nothing was done." };
  const built = await latchTransaction(authority, lamports);
  if (built.step !== "sign") return { reason: "Latch is not set up on this wallet, so nothing was done." };
  const signature = await signAndSend(signer, walletId, built.transaction, key);
  return { signature, hedgedLamports: BigInt(built.preview.quote.hedgedLamports) };
}

// One automatic unlatch of the whole latch. Null when there is nothing for Latch to sign (a leftover
// fee step needs the owner). A repeated close is harmless: it is reduce-only and fills in full or not at all.
export async function autoUnlatch(signing: Signing, signer: SignerConfig | null, authority: Authority, shortLamports: bigint, key: string): Promise<string | null> {
  if (signing === "delegated") {
    const summary = await accountSummary(authority);
    if (summary.status !== "latched") return null;
    const lot = BigInt((await marketSummary()).minimumLamports);
    const tx = await keeperUnlatch(authority, shortLamports / lot);
    await broadcast(tx);
    return tx.signature;
  }
  if (!signer) throw new AutopilotOff("Automatic protection is not available right now.");
  const walletId = await signerOn(signer, authority, await traderAccountOf(authority));
  if (!walletId) throw new AutopilotOff("Event Shield was turned off for this wallet.");
  const built = await unlatchTransaction(authority);
  if (built.step !== "sign" || !("quote" in built)) return null;
  return signAndSend(signer, walletId, built.transaction, key);
}
