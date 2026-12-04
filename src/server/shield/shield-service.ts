import type { Authority } from "@ellipsis-labs/rise";
import { createSolanaRpc, type Signature } from "@solana/kit";
import { eventById, upcomingEvents, type MarketEvent } from "@/lib/events/calendar";
import { readLiveAccount } from "@/lib/phoenix/unlatch";
import { UserError } from "@/server/http";
import { RateLimiter, enforce } from "@/server/rate-limit";
import { accountSummary, latchTransaction, phoenixContext, unlatchTransaction } from "@/server/latch-service";
import { requireOwner } from "./privy-auth";
import {
  createShieldPolicy,
  isShieldPolicy,
  latchSignerPolicy,
  signAndSend,
  signerConfig,
  walletByAddress,
  type SignerConfig,
} from "./privy-signer";
import { cancelMessage, publishAt, qstashConfig, type QStashConfig } from "./qstash";
import {
  activeShields,
  getShield,
  insertShield,
  listShields,
  recordFailure,
  recordSignature,
  setMessages,
  shieldStoreConfigured,
  transition,
  type Shield,
} from "./store";

// Event Shield: latch shortly before a scheduled announcement, unlatch a while after it, signed by
// Latch's policy-limited signer on the user's own Latch wallet.

export const LOCK_LEAD_MS = 30 * 60_000;
export const UNLOCK_AFTER_HOURS = [2, 6, 24] as const;
// QStash's free plan delivers at most seven days ahead.
export const MAX_AHEAD_MS = 7 * 24 * 3_600_000;
const MIN_LEAD_MS = 2 * 60_000;
const DEMO_EVENT_ID = "demo";

const setupByWallet = new RateLimiter(5, 3_600_000);
const createByWallet = new RateLimiter(10, 3_600_000);

interface Ready {
  signer: SignerConfig;
  queue: QStashConfig;
}

function ready(): Ready {
  const signer = signerConfig();
  const queue = qstashConfig();
  if (!signer || !queue || !shieldStoreConfigured()) throw new UserError("Event Shield is not available right now.", 503);
  return { signer, queue };
}

function demoEnabled() {
  return process.env.LATCH_SHIELD_DEMO === "1";
}

// For recording the demo: an announcement a few minutes out, locked one minute before.
function demoEvent(now: number): MarketEvent {
  return {
    id: DEMO_EVENT_ID,
    kind: "rates",
    title: "Demo announcement",
    at: now + 4 * 60_000,
    detail: "A test moment a few minutes from now.",
    tentative: false,
    kalshiEvent: "",
  };
}

export function shieldWindow(event: MarketEvent, unlockAfterHours: number, demo = false) {
  const lockAt = new Date(event.at - (demo ? 60_000 : LOCK_LEAD_MS));
  const unlockAt = new Date(event.at + (demo ? 10 * 60_000 : unlockAfterHours * 3_600_000));
  return { lockAt, unlockAt };
}

function callbackUrl() {
  const origin = process.env.LATCH_PUBLIC_URL ?? "https://latch-two-tau.vercel.app";
  return `${origin.replace(/\/$/, "")}/api/shield/run`;
}

export function shieldableEvents(now: number): MarketEvent[] {
  const events = upcomingEvents(now, 6).filter((e) => e.at - LOCK_LEAD_MS > now + MIN_LEAD_MS && e.at - now < MAX_AHEAD_MS);
  return demoEnabled() ? [demoEvent(now), ...events] : events;
}

async function traderAccountOf(authority: Authority): Promise<string> {
  const { ctx } = phoenixContext();
  try {
    return String((await readLiveAccount(ctx, authority)).traderAccount);
  } catch {
    throw new UserError("Set up Latch first, then turn on Event Shield.", 409);
  }
}

// Whether Latch's signer is on the wallet with exactly the policy made for this user.
async function signerOn(signer: SignerConfig, authority: Authority, traderAccount: string) {
  const wallet = await walletByAddress(signer, authority);
  const policyId = wallet ? latchSignerPolicy(signer, wallet) : null;
  if (!wallet || !policyId) return null;
  const { ctx } = phoenixContext();
  const ok = await isShieldPolicy(signer, policyId, ctx.instructions.addresses.phoenixProgramAddress, traderAccount);
  return ok ? wallet.id : null;
}

export function publicShield(s: Shield) {
  return {
    id: s.id,
    eventId: s.eventId,
    eventTitle: s.eventTitle,
    eventAt: s.eventAt.getTime(),
    lamports: s.lamports,
    lockAt: s.lockAt.getTime(),
    unlockAt: s.unlockAt.getTime(),
    status: s.status,
    lockSignature: s.lockSignature,
    unlockSignature: s.unlockSignature,
    error: s.error,
  };
}

export async function shieldOverview(request: Request, authority: Authority) {
  const owner = await requireOwner(request, authority);
  const { signer } = ready();
  const now = Date.now();
  let signerReady = false;
  if (owner.embedded) {
    try {
      signerReady = Boolean(await signerOn(signer, authority, await traderAccountOf(authority)));
    } catch {
      signerReady = false;
    }
  }
  return {
    embedded: owner.embedded,
    signerReady,
    events: shieldableEvents(now),
    unlockAfterHours: UNLOCK_AFTER_HOURS,
    shields: (await listShields(authority, 10)).map(publicShield),
  };
}

// Makes the per-user policy the browser then attaches to Latch's signer on the user's wallet.
export async function prepareSigner(request: Request, authority: Authority) {
  const owner = await requireOwner(request, authority);
  if (!owner.embedded) throw new UserError("Event Shield runs on Latch wallets.", 409);
  const { signer } = ready();
  enforce(setupByWallet, `wallet:${authority}`);
  const traderAccount = await traderAccountOf(authority);
  const { ctx } = phoenixContext();
  const policyId = await createShieldPolicy(signer, ctx.instructions.addresses.phoenixProgramAddress, traderAccount);
  return { signerId: signer.signerId, policyId };
}

export async function createShield(request: Request, authority: Authority, eventId: string, lamports: bigint, unlockAfterHours: number) {
  const owner = await requireOwner(request, authority);
  if (!owner.embedded) throw new UserError("Event Shield runs on Latch wallets.", 409);
  const { signer, queue } = ready();
  enforce(createByWallet, `wallet:${authority}`);

  const now = Date.now();
  const demo = eventId === DEMO_EVENT_ID && demoEnabled();
  const event = demo ? demoEvent(now) : eventById(eventId);
  if (!event || !shieldableEvents(now).some((e) => e.id === event.id)) throw new UserError("That moment cannot be shielded.", 422);
  if (!(UNLOCK_AFTER_HOURS as readonly number[]).includes(unlockAfterHours)) throw new UserError("Pick when to unlatch.", 422);

  const traderAccount = await traderAccountOf(authority);
  if (!(await signerOn(signer, authority, traderAccount))) throw new UserError("Turn on Event Shield for this wallet first.", 409);
  if ((await activeShields(authority)).length > 0) throw new UserError("One shield at a time. Cancel the current one first.", 409);
  const summary = await accountSummary(authority);
  if (summary.status !== "cash" && summary.status !== "empty") throw new UserError("Unlatch first: a shield latches and unlatches on its own.", 409);

  const { lockAt, unlockAt } = shieldWindow(event, unlockAfterHours, demo);
  if (unlockAt.getTime() - now > MAX_AHEAD_MS) throw new UserError("Pick an earlier unlatch time for this moment.", 422);
  const shield = await insertShield({
    authority,
    eventId: event.id,
    eventTitle: event.title,
    eventAt: new Date(event.at),
    lamports,
    lockAt,
    unlockAt,
    mode: "auto",
  });
  try {
    const url = callbackUrl();
    const lockMessage = await publishAt(queue, url, { id: shield.id, phase: "lock" }, lockAt);
    const unlockMessage = await publishAt(queue, url, { id: shield.id, phase: "unlock" }, unlockAt);
    await setMessages(shield.id, lockMessage, unlockMessage);
  } catch (error) {
    console.error("shield scheduling failed", error);
    await recordFailure(shield.id, "failed", "could not schedule");
    throw new UserError("Could not schedule the shield. Nothing will happen. Please try again.", 503);
  }
  return publicShield((await getShield(shield.id))!);
}

export async function cancelShield(request: Request, authority: Authority, id: string) {
  await requireOwner(request, authority);
  const { queue } = ready();
  const shield = await getShield(id);
  if (!shield || shield.authority !== authority) throw new UserError("Shield not found.", 404);
  const cancelled = await transition(id, "scheduled", "cancelled");
  if (!cancelled) throw new UserError("This shield has already started. Unlatch from the app any time.", 409);
  await Promise.all(
    [shield.lockMessage, shield.unlockMessage].filter((m): m is string => Boolean(m)).map((m) => cancelMessage(queue, m).catch(() => undefined)),
  );
  return publicShield(cancelled);
}

async function confirm(signature: string) {
  const { config } = phoenixContext();
  const rpc = createSolanaRpc(config.rpcUrl);
  for (let i = 0; i < 20; i += 1) {
    const { value } = await rpc.getSignatureStatuses([signature as Signature]).send();
    const status = value[0];
    if (status?.err) throw new Error("transaction failed on chain");
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") return;
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
  throw new Error("transaction not confirmed in time");
}

async function runLock(signer: SignerConfig, shield: Shield) {
  const claimed = await transition(shield.id, "scheduled", "locking");
  if (!claimed) return "skipped";
  try {
    const authority = shield.authority as Authority;
    const walletId = await signerOn(signer, authority, await traderAccountOf(authority));
    if (!walletId) throw new Error("Event Shield was turned off for this wallet");
    const built = await latchTransaction(authority, shield.lamports);
    if (built.step !== "sign") throw new Error("Latch is not set up on this wallet");
    const signature = await signAndSend(signer, walletId, built.transaction, `shield-${shield.id}-lock`);
    await confirm(signature);
    await recordSignature(shield.id, "lock", signature, "locked");
    return "locked";
  } catch (error) {
    const reason = error instanceof Error ? error.message : "lock failed";
    console.error("shield lock failed", shield.id, reason);
    await recordFailure(shield.id, "failed", reason);
    const queue = qstashConfig();
    if (queue && shield.unlockMessage) await cancelMessage(queue, shield.unlockMessage).catch(() => undefined);
    return "failed";
  }
}

async function runUnlock(signer: SignerConfig, shield: Shield) {
  const claimed = await transition(shield.id, "locked", "unlocking");
  if (!claimed) return "skipped";
  try {
    const authority = shield.authority as Authority;
    const walletId = await signerOn(signer, authority, await traderAccountOf(authority));
    if (!walletId) throw new Error("Event Shield was turned off for this wallet");
    const built = await unlatchTransaction(authority);
    // Only the unlatch itself is signed here. A leftover fee step needs the user's Phoenix sign-in
    // and goes through swap routes the shield's policy does not allow, so the app finishes it.
    if (built.step !== "sign" || !("quote" in built)) {
      await recordSignature(shield.id, "unlock", "", "done");
      return "done";
    }
    const signature = await signAndSend(signer, walletId, built.transaction, `shield-${shield.id}-unlock`);
    await confirm(signature);
    await recordSignature(shield.id, "unlock", signature, "done");
    return "done";
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unlock failed";
    console.error("shield unlock failed", shield.id, reason);
    // Still latched: the user unlatches from the app as usual.
    await recordFailure(shield.id, "failed", `${reason}. Unlatch from the app.`);
    return "failed";
  }
}

export async function runShield(id: string, phase: "lock" | "unlock") {
  const signer = signerConfig();
  if (!signer) throw new Error("signer not configured");
  const shield = await getShield(id);
  if (!shield) return "missing";
  return phase === "lock" ? runLock(signer, shield) : runUnlock(signer, shield);
}
