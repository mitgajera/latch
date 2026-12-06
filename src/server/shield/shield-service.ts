import type { Authority } from "@ellipsis-labs/rise";
import { eventById, upcomingEvents, type MarketEvent } from "@/lib/events/calendar";
import { readLiveAccount } from "@/lib/phoenix/unlatch";
import { UserError } from "@/server/http";
import { RateLimiter, enforce } from "@/server/rate-limit";
import { accountSummary, phoenixContext } from "@/server/latch-service";
import { requireOwner } from "./privy-auth";
import { autoLatch, autoUnlatch, automationFor, readyToLatch, settlePending } from "./automation";
import { AutopilotOff, keeperConfigured } from "./keeper";
import {
  createShieldPolicy,
  PrivySignerError,
  isShieldPolicy,
  latchSignerPolicy,
  signerConfig,
  walletByAddress,
  type SignerConfig,
} from "./privy-signer";
import { cancelMessage, publishAt, qstashConfig, type QStashConfig } from "./qstash";
import {
  activeShields,
  activeTriggers,
  getShield,
  insertShield,
  listShields,
  recordFailure,
  recordLock,
  shieldPending,
  recordSignature,
  ShieldExists,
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
const ONE_AT_A_TIME = "One shield at a time. Cancel the current one first.";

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

export function shieldCallbackUrl() {
  const origin = process.env.LATCH_PUBLIC_URL ?? "https://latch-two-tau.vercel.app";
  return `${origin.replace(/\/$/, "")}/api/shield/run`;
}

export function shieldableEvents(now: number): MarketEvent[] {
  const events = upcomingEvents(now, 6).filter((e) => e.at - LOCK_LEAD_MS > now + MIN_LEAD_MS && e.at - now < MAX_AHEAD_MS);
  return demoEnabled() ? [demoEvent(now), ...events] : events;
}

export async function traderAccountOf(authority: Authority): Promise<string> {
  const { ctx } = phoenixContext();
  try {
    return String((await readLiveAccount(ctx, authority)).traderAccount);
  } catch {
    throw new UserError("Set up Latch first, then turn on Event Shield.", 409);
  }
}

// Whether Latch's signer is on the wallet with exactly the policy made for this user.
export async function signerOn(signer: SignerConfig, authority: Authority, traderAccount: string) {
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
  // Ready when Latch can sign for this wallet: its Privy signer on a Latch wallet, or autopilot on any wallet.
  const automation = await automationFor(authority, owner.embedded, signer).catch(() => null);
  const signerReady = automation !== null;
  return {
    embedded: owner.embedded,
    signerReady,
    automation,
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
  const { signer, queue } = ready();
  enforce(createByWallet, `wallet:${authority}`);

  const now = Date.now();
  const demo = eventId === DEMO_EVENT_ID && demoEnabled();
  const event = demo ? demoEvent(now) : eventById(eventId);
  if (!event || !shieldableEvents(now).some((e) => e.id === event.id)) throw new UserError("That moment cannot be shielded.", 422);
  if (!(UNLOCK_AFTER_HOURS as readonly number[]).includes(unlockAfterHours)) throw new UserError("Pick when to unlatch.", 422);

  const signing = await automationFor(authority, owner.embedded, signer);
  if (!signing) throw new UserError(owner.embedded ? "Turn on Event Shield for this wallet first." : "Turn on autopilot for this wallet first.", 409);
  if ((await activeShields(authority)).length > 0) throw new UserError(ONE_AT_A_TIME, 409);
  if ((await activeTriggers(authority)).length > 0) throw new UserError("An automatic protection is already set. Cancel it first.", 409);
  const ready_ = await readyToLatch(signing, authority, signing === "delegated" ? lamports : undefined);
  if (!ready_.ok) throw new UserError(ready_.reason.replace(", so nothing was done", "").replace(", so it left things as they were", ""), 409);

  const { lockAt, unlockAt } = shieldWindow(event, unlockAfterHours, demo);
  if (unlockAt.getTime() - now > MAX_AHEAD_MS) throw new UserError("Pick an earlier unlatch time for this moment.", 422);
  let shield: Shield;
  try {
    shield = await insertShield({
    authority,
    eventId: event.id,
    eventTitle: event.title,
    eventAt: new Date(event.at),
    lamports,
    lockAt,
    unlockAt,
    mode: "auto",
    signing,
    });
  } catch (error) {
    if (error instanceof ShieldExists) throw new UserError(ONE_AT_A_TIME, 409);
    throw error;
  }
  try {
    const url = shieldCallbackUrl();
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

// Errors worth another try: a timeout or a busy Privy, RPC or Phoenix. QStash retries the call, and
// every retry reuses the same Privy idempotency key, so a send that already went through is answered
// from Privy's record instead of being sent again.
export class RetryLater extends Error {}

const LOCK_GRACE_MS = 5 * 60_000;

export function isPermanent(error: unknown): boolean {
  return error instanceof PrivySignerError && error.status !== undefined && error.status >= 400 && error.status < 500 && error.status !== 429;
}

async function lockFailed(shield: Shield, reason: string) {
  await recordFailure(shield.id, "failed", reason);
  const queue = qstashConfig();
  if (queue && shield.unlockMessage) await cancelMessage(queue, shield.unlockMessage).catch(() => undefined);
  return "failed";
}

async function runLock(signer: SignerConfig | null, shield: Shield, lastAttempt: boolean) {
  if (Date.now() > shield.eventAt.getTime() + LOCK_GRACE_MS) {
    const late = await transition(shield.id, "scheduled", "failed");
    if (late) await lockFailed(late, "Latch could not start in time, so nothing was done.");
    return "late";
  }
  const claimed = await transition(shield.id, "scheduled", "locking");
  if (!claimed) return "skipped";
  const authority = shield.authority as Authority;
  try {
    if (shield.signing === "delegated") {
      // Settle an autopilot send from an earlier attempt before anything else: adopt it if it latched,
      // wait while it can still land, and only then consider sending a new one.
      const settled = await settlePending(authority, { signature: shield.pendingSignature, validHeight: shield.pendingValidHeight });
      if (settled && "wait" in settled) throw new RetryLater();
      if (settled && "adopted" in settled) {
        await recordLock(shield.id, settled.adopted, settled.hedgedLamports);
        return "adopted";
      }
      if (shield.pendingSignature) await shieldPending(shield.id, null, null);
    }
    const state = await readyToLatch(shield.signing, authority, shield.signing === "delegated" ? shield.lamports : undefined);
    if (!state.ok) return await lockFailed(claimed, state.reason);
    const latched = await autoLatch(shield.signing, signer, authority, shield.lamports, `shield-${shield.id}-lock`, (signature, height) =>
      shieldPending(shield.id, signature, height),
    );
    if ("reason" in latched) return await lockFailed(claimed, latched.reason);
    if (!("signature" in latched)) throw new RetryLater();
    await recordLock(shield.id, latched.signature, latched.hedgedLamports);
    return "locked";
  } catch (error) {
    if (error instanceof RetryLater && !lastAttempt) {
      await transition(shield.id, "locking", "scheduled");
      throw error;
    }
    console.error("shield lock failed", shield.id, error);
    if (isPermanent(error) || error instanceof AutopilotOff || error instanceof RangeError || lastAttempt) {
      return await lockFailed(claimed, error instanceof AutopilotOff ? "Autopilot was turned off for this wallet, so nothing was done." : "The shield could not latch, so nothing was done.");
    }
    await transition(shield.id, "locking", "scheduled");
    throw new RetryLater();
  }
}

async function runUnlock(signer: SignerConfig | null, shield: Shield, lastAttempt: boolean) {
  // A lock run that was cut off may have left "locking"; the latch itself is read from Phoenix below.
  const claimed = (await transition(shield.id, "locked", "unlocking")) ?? (await transition(shield.id, "locking", "unlocking"));
  if (!claimed) return "skipped";
  const authority = shield.authority as Authority;
  const back = shield.status === "locking" ? "locking" : "locked";
  try {
    const summary = await accountSummary(authority);
    if (summary.status !== "latched") {
      await recordSignature(shield.id, "unlock", "", "done");
      return "done";
    }
    if (claimed.hedgedLamports === null || BigInt(summary.shortLamports) !== claimed.hedgedLamports) {
      await recordFailure(shield.id, "done", "Your latch changed after the shield started, so it was left for you to unlatch.");
      return "changed";
    }
    // Only the unlatch itself is signed here. A leftover fee step needs the owner, so the app finishes it.
    const signature = await autoUnlatch(shield.signing, signer, authority, claimed.hedgedLamports, `shield-${shield.id}-unlock`);
    await recordSignature(shield.id, "unlock", signature ?? "", "done");
    return "done";
  } catch (error) {
    console.error("shield unlock failed", shield.id, error);
    if (isPermanent(error) || error instanceof AutopilotOff || lastAttempt) {
      await recordFailure(shield.id, "failed", "The shield could not unlatch. Unlatch from the app.");
      return "failed";
    }
    await transition(shield.id, "unlocking", back);
    throw new RetryLater();
  }
}

export async function runShield(id: string, phase: "lock" | "unlock", lastAttempt: boolean) {
  const signer = signerConfig();
  if (!signer && !keeperConfigured()) throw new RetryLater();
  const shield = await getShield(id);
  if (!shield) return "missing";
  return phase === "lock" ? runLock(signer, shield, lastAttempt) : runUnlock(signer, shield, lastAttempt);
}
