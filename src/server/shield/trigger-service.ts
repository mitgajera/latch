import type { Authority } from "@ellipsis-labs/rise";
import { createSolanaRpc, type Signature } from "@solana/kit";
import {
  DROP_CHOICES,
  MAX_HOURS_CHOICES,
  ODDS_CHOICES,
  belowPercent,
  levelBelow,
  oddsTriggered,
  priceTriggered,
  shouldRelease,
  type TriggerKind,
} from "@/lib/latch/triggers";
import { UserError } from "@/server/http";
import { RateLimiter, enforce } from "@/server/rate-limit";
import { accountSummary, latchTransaction, marketSummary, phoenixContext, unlatchTransaction } from "@/server/latch-service";
import { solOddsAt } from "@/server/odds-service";
import { requireOwner } from "./privy-auth";
import { signAndSend, signerConfig, type SignerConfig } from "./privy-signer";
import { qstashConfig, upsertSchedule } from "./qstash";
import { isPermanent, signerOn, traderAccountOf } from "./shield-service";
import {
  activeShields,
  activeTriggers,
  insertTrigger,
  listTriggers,
  moveTrigger,
  shieldStoreConfigured,
  triggerEnded,
  triggerLocked,
  TriggerExists,
  workingTriggers,
  getTrigger,
  type TriggerRow,
} from "./store";

// Odds Shield and Price Shield. Every five minutes QStash calls /api/trigger/run; armed triggers whose
// market has turned are latched, and latched ones whose market has calmed or whose time is up are
// unlatched, through Event Shield's policy-limited signer and with the same safety checks.

const SCHEDULE_ID = "latch-triggers";
const RUN_BUDGET_MS = 40_000;
const createByWallet = new RateLimiter(10, 3_600_000);

export function triggerCallbackUrl() {
  const origin = process.env.LATCH_PUBLIC_URL ?? "https://latch-two-tau.vercel.app";
  return `${origin.replace(/\/$/, "")}/api/trigger/run`;
}

function ready() {
  const signer = signerConfig();
  const queue = qstashConfig();
  if (!signer || !queue || !shieldStoreConfigured()) throw new UserError("Automatic protection is not available right now.", 503);
  return { signer, queue };
}

export function publicTrigger(t: TriggerRow) {
  return {
    id: t.id,
    kind: t.kind,
    levelMicroUsd: t.levelMicroUsd,
    thresholdPercent: t.thresholdPercent,
    lamports: t.lamports,
    maxHours: t.maxHours,
    status: t.status,
    lockedAt: t.lockedAt?.getTime() ?? null,
    lockSignature: t.lockSignature,
    unlockSignature: t.unlockSignature,
    note: t.note,
  };
}

// The live odds of SOL closing below each offered level, for the setup screen.
async function levelOdds(price: bigint) {
  return Promise.all(
    DROP_CHOICES.map(async (dropPercent) => {
      const level = levelBelow(price, dropPercent);
      const odds = await solOddsAt(level).catch(() => null);
      return {
        dropPercent,
        levelMicroUsd: level,
        strikeMicroUsd: odds?.strikeMicroUsd ?? null,
        belowPercent: odds ? belowPercent(odds.probabilityPercent) : null,
        closesAt: odds?.closesAt ?? null,
        url: odds?.url ?? null,
      };
    }),
  );
}

export async function triggerOverview(request: Request, authority: Authority) {
  const owner = await requireOwner(request, authority);
  const { signer } = ready();
  const { markPriceMicroUsd } = await marketSummary();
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
    priceMicroUsd: markPriceMicroUsd,
    levels: await levelOdds(markPriceMicroUsd),
    oddsChoices: ODDS_CHOICES,
    maxHoursChoices: MAX_HOURS_CHOICES,
    triggers: (await listTriggers(authority, 5)).map(publicTrigger),
  };
}

export async function createTrigger(
  request: Request,
  authority: Authority,
  input: { kind: TriggerKind; dropPercent: number; thresholdPercent: number | null; lamports: bigint; maxHours: number },
) {
  const owner = await requireOwner(request, authority);
  if (!owner.embedded) throw new UserError("Automatic protection runs on Latch wallets.", 409);
  const { signer, queue } = ready();
  enforce(createByWallet, `wallet:${authority}`);
  if (!(DROP_CHOICES as readonly number[]).includes(input.dropPercent)) throw new UserError("Pick how far SOL would fall.", 422);
  if (!(MAX_HOURS_CHOICES as readonly number[]).includes(input.maxHours)) throw new UserError("Pick how long to stay latched at most.", 422);
  if (input.kind === "odds" && !(ODDS_CHOICES as readonly number[]).includes(input.thresholdPercent ?? -1)) {
    throw new UserError("Pick the odds that should trigger it.", 422);
  }
  if (!(await signerOn(signer, authority, await traderAccountOf(authority)))) {
    throw new UserError("Turn on Event Shield for this wallet first.", 409);
  }
  if ((await activeShields(authority)).length > 0) throw new UserError("An Event Shield is already set. Cancel it first.", 409);
  const summary = await accountSummary(authority);
  if (summary.status !== "cash" && summary.status !== "empty") throw new UserError("Unlatch first: this latches and unlatches on its own.", 409);

  const { markPriceMicroUsd } = await marketSummary();
  const level = levelBelow(markPriceMicroUsd, input.dropPercent);
  await upsertSchedule(queue, SCHEDULE_ID, triggerCallbackUrl(), "*/5 * * * *");
  try {
    const trigger = await insertTrigger({
      authority,
      kind: input.kind,
      levelMicroUsd: level,
      thresholdPercent: input.kind === "odds" ? input.thresholdPercent : null,
      lamports: input.lamports,
      maxHours: input.maxHours,
    });
    return publicTrigger(trigger);
  } catch (error) {
    if (error instanceof TriggerExists) throw new UserError("One automatic protection at a time. Cancel the current one first.", 409);
    throw error;
  }
}

export async function cancelTrigger(request: Request, authority: Authority, id: string) {
  await requireOwner(request, authority);
  const trigger = await getTrigger(id);
  if (!trigger || trigger.authority !== authority) throw new UserError("Not found.", 404);
  const cancelled = await moveTrigger(id, "armed", "cancelled");
  if (!cancelled) throw new UserError("It has already latched. Unlatch from the app any time.", 409);
  return publicTrigger(cancelled);
}

async function confirmed(signature: string): Promise<boolean> {
  const rpc = createSolanaRpc(phoenixContext().config.rpcUrl);
  for (let i = 0; i < 8; i += 1) {
    const { value } = await rpc.getSignatureStatuses([signature as Signature]).send();
    const status = value[0];
    if (status?.err) return false;
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") return true;
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
  return false;
}

async function lock(signer: SignerConfig, t: TriggerRow): Promise<string> {
  const claimed = await moveTrigger(t.id, "armed", "locking");
  if (!claimed) return "skipped";
  const authority = t.authority as Authority;
  try {
    const walletId = await signerOn(signer, authority, await traderAccountOf(authority));
    if (!walletId) {
      await triggerEnded(t.id, "failed", "Event Shield was turned off for this wallet, so nothing was done.");
      return "no signer";
    }
    const summary = await accountSummary(authority);
    if (summary.status !== "cash" && summary.status !== "empty") {
      await triggerEnded(t.id, "failed", "You latched or unlatched yourself first, so it left things as they were.");
      return "changed";
    }
    const built = await latchTransaction(authority, t.lamports);
    if (built.step !== "sign") {
      await triggerEnded(t.id, "failed", "Latch is not set up on this wallet, so nothing was done.");
      return "not set up";
    }
    const signature = await signAndSend(signer, walletId, built.transaction, `trigger-${t.id}-lock`);
    if (!(await confirmed(signature))) {
      // The same idempotency key answers a retry from Privy's record, so the next check is safe.
      await moveTrigger(t.id, "locking", "armed");
      return "not confirmed";
    }
    await triggerLocked(t.id, signature, BigInt(built.preview.quote.hedgedLamports));
    return "locked";
  } catch (error) {
    console.error("trigger lock failed", t.id, error);
    if (isPermanent(error)) await triggerEnded(t.id, "failed", "It could not latch, so nothing was done.");
    else await moveTrigger(t.id, "locking", "armed");
    return "error";
  }
}

async function release(signer: SignerConfig, t: TriggerRow, reason: string): Promise<string> {
  const claimed = await moveTrigger(t.id, "locked", "unlocking");
  if (!claimed) return "skipped";
  const authority = t.authority as Authority;
  try {
    const summary = await accountSummary(authority);
    if (summary.status !== "latched") {
      await triggerEnded(t.id, "done", "You unlatched yourself, so it was already done.");
      return "already unlatched";
    }
    if (t.hedgedLamports === null || BigInt(summary.shortLamports) !== t.hedgedLamports) {
      await triggerEnded(t.id, "done", "Your latch changed after it started, so it was left for you to unlatch.");
      return "changed";
    }
    const walletId = await signerOn(signer, authority, await traderAccountOf(authority));
    if (!walletId) {
      await triggerEnded(t.id, "failed", "Event Shield was turned off for this wallet. Unlatch from the app.");
      return "no signer";
    }
    const built = await unlatchTransaction(authority);
    if (built.step !== "sign" || !("quote" in built)) {
      await triggerEnded(t.id, "done", reason);
      return "nothing to sign";
    }
    const signature = await signAndSend(signer, walletId, built.transaction, `trigger-${t.id}-unlock`);
    if (!(await confirmed(signature))) {
      await moveTrigger(t.id, "unlocking", "locked");
      return "not confirmed";
    }
    await triggerEnded(t.id, "done", reason, signature);
    return "released";
  } catch (error) {
    console.error("trigger release failed", t.id, error);
    if (isPermanent(error)) await triggerEnded(t.id, "failed", "It could not unlatch. Unlatch from the app.");
    else await moveTrigger(t.id, "unlocking", "locked");
    return "error";
  }
}

// One five-minute pass. Odds are read once per level and shared across wallets.
export async function runTriggers(now = Date.now()): Promise<Record<string, string>> {
  const signer = signerConfig();
  if (!signer) throw new Error("signer not configured");
  const triggers = await workingTriggers();
  if (triggers.length === 0) return { triggers: "none" };
  const { markPriceMicroUsd } = await marketSummary();
  const oddsByLevel = new Map<string, number | null>();
  const below = async (level: bigint) => {
    const key = level.toString();
    if (!oddsByLevel.has(key)) {
      const odds = await solOddsAt(level, now).catch(() => null);
      oddsByLevel.set(key, odds ? belowPercent(odds.probabilityPercent) : null);
    }
    return oddsByLevel.get(key) ?? null;
  };

  const outcome: Record<string, string> = {};
  const started = Date.now();
  for (const t of triggers) {
    if (Date.now() - started > RUN_BUDGET_MS) break;
    // Left mid-step by a run that was cut off (each run finishes well inside five minutes): read the
    // account to see what actually happened, and carry on from there.
    if (t.status === "locking") {
      const summary = await accountSummary(t.authority as Authority).catch(() => null);
      if (summary?.status === "latched") await triggerLocked(t.id, "", BigInt(summary.shortLamports));
      else if (summary) await moveTrigger(t.id, "locking", "armed");
      outcome[t.id] = "repaired";
      continue;
    }
    if (t.status === "unlocking") {
      await moveTrigger(t.id, "unlocking", "locked");
      outcome[t.id] = "repaired";
      continue;
    }
    if (t.status === "armed") {
      const fired =
        t.kind === "price"
          ? priceTriggered(markPriceMicroUsd, t.levelMicroUsd)
          : oddsTriggered((await below(t.levelMicroUsd)) ?? -1, t.thresholdPercent ?? 101);
      outcome[t.id] = fired ? await lock(signer, t) : "waiting";
    } else if (t.status === "locked" && t.lockedAt) {
      const odds = t.kind === "odds" ? await below(t.levelMicroUsd) : null;
      const timeUp = now - t.lockedAt.getTime() >= t.maxHours * 3_600_000;
      if (shouldRelease({ kind: t.kind, thresholdPercent: t.thresholdPercent, maxHours: t.maxHours, lockedAt: t.lockedAt.getTime() }, now, odds)) {
        const reason = timeUp ? "Its time was up, so Latch unlatched for you." : "The market calmed down, so Latch unlatched for you.";
        outcome[t.id] = await release(signer, t, reason);
      } else outcome[t.id] = "holding";
    }
  }
  return outcome;
}

export async function hasActiveTrigger(authority: string): Promise<boolean> {
  return (await activeTriggers(authority)).length > 0;
}
