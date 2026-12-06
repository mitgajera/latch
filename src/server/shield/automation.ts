import type { Authority } from "@ellipsis-labs/rise";
import { autopilotActive, readDelegation } from "@/lib/phoenix/delegation";
import { accountSummary, latchTransaction, marketSummary, phoenixContext, unlatchTransaction } from "@/server/latch-service";
import { keeperConfigured, keeperLatch, keeperSigner, keeperUnlatch } from "./keeper";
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
// SOL waiting in the owner's own Phoenix account.
export async function readyToLatch(signing: Signing, authority: Authority): Promise<{ ok: true } | { ok: false; reason: string }> {
  const summary = await accountSummary(authority);
  if (summary.status === "latched") return { ok: false, reason: "You latched yourself first, so it left things as they were." };
  if (signing === "privy") {
    return summary.status === "cash" || summary.status === "empty"
      ? { ok: true }
      : { ok: false, reason: "Your last unlatch still has a step left, so nothing was done. Finish it in the app." };
  }
  return summary.status === "reserve"
    ? { ok: true }
    : { ok: false, reason: "There is no SOL ready in your Phoenix account for autopilot, so nothing was done." };
}

export type Latched = { signature: string; hedgedLamports: bigint } | { reason: string };

// One automatic latch. `key` makes a Privy send idempotent; an autopilot send is guarded by the
// state check above instead, which a landed latch no longer passes.
export async function autoLatch(signing: Signing, signer: SignerConfig | null, authority: Authority, lamports: bigint, key: string): Promise<Latched> {
  if (signing === "delegated") return keeperLatch(authority, lamports);
  if (!signer) return { reason: "Automatic protection is not available right now." };
  const walletId = await signerOn(signer, authority, await traderAccountOf(authority));
  if (!walletId) return { reason: "Event Shield was turned off for this wallet, so nothing was done." };
  const built = await latchTransaction(authority, lamports);
  if (built.step !== "sign") return { reason: "Latch is not set up on this wallet, so nothing was done." };
  const signature = await signAndSend(signer, walletId, built.transaction, key);
  return { signature, hedgedLamports: BigInt(built.preview.quote.hedgedLamports) };
}

// One automatic unlatch of the whole latch. Null when there is nothing for Latch to sign (a leftover
// fee step needs the owner).
export async function autoUnlatch(signing: Signing, signer: SignerConfig | null, authority: Authority, shortLamports: bigint, key: string): Promise<string | null> {
  if (signing === "delegated") {
    const summary = await accountSummary(authority);
    if (summary.status !== "latched") return null;
    const lot = BigInt((await marketSummary()).minimumLamports);
    return keeperUnlatch(authority, shortLamports / lot);
  }
  if (!signer) throw new Error("signer not configured");
  const walletId = await signerOn(signer, authority, await traderAccountOf(authority));
  if (!walletId) throw new Error("Event Shield was turned off for this wallet");
  const built = await unlatchTransaction(authority);
  if (built.step !== "sign" || !("quote" in built)) return null;
  return signAndSend(signer, walletId, built.transaction, key);
}
