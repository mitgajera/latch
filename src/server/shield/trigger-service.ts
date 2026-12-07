import type { Authority } from "@ellipsis-labs/rise";
import { createSolanaRpc, type Signature } from "@solana/kit";
import {
  DROP_CHOICES,
  EARN_CHOICES,
  EARN_FLOOR_PERCENT,
  EARN_MAX_HOURS,
  EARN_WINDOW_HOURS,
  MAX_HOURS_CHOICES,
  earnTriggered,
  recentYearly,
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
import { accountSummary, marketSummary, phoenixContext } from "@/server/latch-service";
import { solOddsAt } from "@/server/odds-service";
import { requireOwner } from "./privy-auth";
import { recentRates } from "./guard-service";
import { yearlyPercent } from "@/lib/latch/guard";
import { autoLatch, autoUnlatch, automationFor, readyToLatch } from "./automation";
import { AutopilotOff, keeperConfigured } from "./keeper";
import { signerConfig, type SignerConfig } from "./privy-signer";
import { qstashConfig, upsertSchedule } from "./qstash";
import { isPermanent } from "./shield-service";
import {
  activeShields,
  activeTriggers,
  insertTrigger,
  listTriggers,
  moveTrigger,
  shieldStoreConfigured,
  triggerEnded,
  triggerLocked,
  triggerSent,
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

// The recent average yearly rate for the setup screen, or null when Phoenix's history is not available.
async function currentYearly(): Promise<number | null> {
  const rates = await recentRates(EARN_WINDOW_HOURS * 2).catch(() => []);
  const value = recentYearly(
    rates.map((r) => ({ timestamp: r.timestamp, yearlyPercent: yearlyPercent(r.percentPerHour) })),
    Math.floor(Date.now() / 1000),
  );
  return value === null ? null : Math.round(value * 10) / 10;
}

export async function triggerOverview(request: Request, authority: Authority) {
  const owner = await requireOwner(request, authority);
  const { signer } = ready();
  const { markPriceMicroUsd } = await marketSummary();
  // Ready when Latch can sign for this wallet: its Privy signer on a Latch wallet, or autopilot on any wallet.
  const automation = await automationFor(authority, owner.embedded, signer).catch(() => null);
  const signerReady = automation !== null;
  return {
    embedded: owner.embedded,
    signerReady,
    automation,
    priceMicroUsd: markPriceMicroUsd,
    levels: await levelOdds(markPriceMicroUsd),
    oddsChoices: ODDS_CHOICES,
    earnChoices: EARN_CHOICES,
    earnFloorPercent: EARN_FLOOR_PERCENT,
    earningYearlyNow: await currentYearly(),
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
  const { signer, queue } = ready();
  enforce(createByWallet, `wallet:${authority}`);
  const earn = input.kind === "earn";
  if (earn && !(EARN_CHOICES as readonly number[]).includes(input.thresholdPercent ?? -1)) throw new UserError("Pick the yearly rate that should trigger it.", 422);
  if (!earn && !(DROP_CHOICES as readonly number[]).includes(input.dropPercent)) throw new UserError("Pick how far SOL would fall.", 422);
  if (!earn && !(MAX_HOURS_CHOICES as readonly number[]).includes(input.maxHours)) throw new UserError("Pick how long to stay latched at most.", 422);
  if (input.kind === "odds" && !(ODDS_CHOICES as readonly number[]).includes(input.thresholdPercent ?? -1)) {
    throw new UserError("Pick the odds that should trigger it.", 422);
  }
  const signing = await automationFor(authority, owner.embedded, signer);
  if (!signing) throw new UserError(owner.embedded ? "Turn on Event Shield for this wallet first." : "Turn on autopilot for this wallet first.", 409);
  if ((await activeShields(authority)).length > 0) throw new UserError("An Event Shield is already set. Cancel it first.", 409);
  const state = await readyToLatch(signing, authority, signing === "delegated" ? input.lamports : undefined);
  if (!state.ok) throw new UserError(state.reason.replace(", so nothing was done", "").replace(", so it left things as they were", ""), 409);

  const { markPriceMicroUsd } = await marketSummary();
  const level = earn ? 0n : levelBelow(markPriceMicroUsd, input.dropPercent);
  await upsertSchedule(queue, SCHEDULE_ID, triggerCallbackUrl(), "*/5 * * * *");
  try {
    const trigger = await insertTrigger({
      authority,
      kind: input.kind,
      levelMicroUsd: level,
      thresholdPercent: input.kind === "price" ? null : input.thresholdPercent,
      lamports: input.lamports,
      maxHours: earn ? EARN_MAX_HOURS : input.maxHours,
      signing,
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

type Landing = "confirmed" | "failed" | "unknown";

async function landing(signature: string): Promise<Landing> {
  const rpc = createSolanaRpc(phoenixContext().config.rpcUrl);
  for (let i = 0; i < 8; i += 1) {
    const { value } = await rpc.getSignatureStatuses([signature as Signature], { searchTransactionHistory: true }).send();
    const status = value[0];
    if (status?.err) return "failed";
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") return "confirmed";
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
  return "unknown";
}

// Problems a retry cannot fix (low balance, setup, a refused amount) end the trigger with the reason.
function endsIt(error: unknown) {
  return isPermanent(error) || error instanceof UserError || error instanceof AutopilotOff || error instanceof RangeError;
}

async function lock(signer: SignerConfig | null, t: TriggerRow): Promise<string> {
  const claimed = await moveTrigger(t.id, "armed", "locking");
  if (!claimed) return "skipped";
  const authority = t.authority as Authority;
  try {
    const summary = await accountSummary(authority);
    if (summary.status === "latched") {
      // A send from an earlier check landed after its wait ended: this latch is the trigger's own.
      if (t.pendingSignature) {
        await triggerLocked(t.id, t.pendingSignature, BigInt(summary.shortLamports));
        return "adopted";
      }
      await triggerEnded(t.id, "failed", "You latched yourself first, so it left things as they were.");
      return "changed";
    }
    const state = await readyToLatch(t.signing, authority, t.signing === "delegated" ? t.lamports : undefined);
    if (!state.ok) {
      await triggerEnded(t.id, "failed", state.reason);
      return "not ready";
    }
    // Each attempt signs under its own key; the previous attempt's transaction has long expired by now.
    const attempt = t.attempt + 1;
    const latched = await autoLatch(t.signing, signer, authority, t.lamports, `trigger-${t.id}-lock-${attempt}`, (signature, height) =>
      triggerSent(t.id, attempt, signature, height),
    );
    if ("reason" in latched) {
      await triggerEnded(t.id, "failed", latched.reason);
      return "refused";
    }
    if (!("signature" in latched)) {
      await moveTrigger(t.id, "locking", "armed");
      return "waiting";
    }
    await triggerSent(t.id, attempt, latched.signature);
    const landed = await landing(latched.signature);
    if (landed === "confirmed") {
      await triggerLocked(t.id, latched.signature, latched.hedgedLamports);
      return "locked";
    }
    await moveTrigger(t.id, "locking", "armed");
    return landed === "failed" ? "failed on chain, will retry" : "not confirmed yet";
  } catch (error) {
    console.error("trigger lock failed", t.id, error);
    if (endsIt(error)) await triggerEnded(t.id, "failed", error instanceof UserError ? error.message : "It could not latch, so nothing was done.");
    else await moveTrigger(t.id, "locking", "armed");
    return "error";
  }
}

async function release(signer: SignerConfig | null, t: TriggerRow, reason: string): Promise<string> {
  const claimed = await moveTrigger(t.id, "locked", "unlocking");
  if (!claimed) return "skipped";
  const authority = t.authority as Authority;
  try {
    const summary = await accountSummary(authority);
    if (summary.status !== "latched") {
      // Either an earlier unlatch from this trigger landed late, or the user unlatched themselves.
      await triggerEnded(t.id, "done", t.pendingSignature ? reason : "You unlatched yourself, so it was already done.", t.pendingSignature);
      return "already unlatched";
    }
    if (t.hedgedLamports === null || BigInt(summary.shortLamports) !== t.hedgedLamports) {
      await triggerEnded(t.id, "done", "Your latch changed after it started, so it was left for you to unlatch.");
      return "changed";
    }
    const attempt = t.attempt + 1;
    const signature = await autoUnlatch(t.signing, signer, authority, t.hedgedLamports, `trigger-${t.id}-unlock-${attempt}`);
    if (!signature) {
      await triggerEnded(t.id, "done", reason);
      return "nothing to sign";
    }
    await triggerSent(t.id, attempt, signature);
    const landed = await landing(signature);
    if (landed === "confirmed") {
      await triggerEnded(t.id, "done", reason, signature);
      return "released";
    }
    await moveTrigger(t.id, "unlocking", "locked");
    return landed === "failed" ? "failed on chain, will retry" : "not confirmed yet";
  } catch (error) {
    console.error("trigger release failed", t.id, error);
    if (endsIt(error)) await triggerEnded(t.id, "failed", "It could not unlatch. Unlatch from the app.");
    else await moveTrigger(t.id, "unlocking", "locked");
    return "error";
  }
}

// One five-minute pass. Odds are read once per level and shared across wallets.
export async function runTriggers(now = Date.now()): Promise<Record<string, string>> {
  const signer = signerConfig();
  if (!signer && !keeperConfigured()) throw new Error("no signer configured");
  // Releases first, so a wallet whose time is up is never starved by new latches.
  const rank = (status: string) => (status === "locked" || status === "unlocking" ? 0 : 1);
  const triggers = (await workingTriggers()).sort((a, b) => rank(a.status) - rank(b.status));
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

  // Earn Autopilot: the average yearly rate of the last few settled hours, read once per run.
  let yearly: number | null | undefined;
  const earnRate = async () => {
    if (yearly === undefined) {
      const rates = await recentRates(EARN_WINDOW_HOURS * 2).catch(() => []);
      yearly = recentYearly(
        rates.map((r) => ({ timestamp: r.timestamp, yearlyPercent: yearlyPercent(r.percentPerHour) })),
        Math.floor(now / 1000),
      );
    }
    return yearly;
  };

  const outcome: Record<string, string> = {};
  const started = Date.now();
  for (const t of triggers) {
    if (Date.now() - started > RUN_BUDGET_MS) break;
    // Left mid-step by a run that was cut off (each run finishes well inside five minutes): read the
    // account to see what actually happened, and carry on from there.
    if (t.status === "locking") {
      const summary = await accountSummary(t.authority as Authority).catch(() => null);
      if (summary?.status === "latched") await triggerLocked(t.id, t.pendingSignature, BigInt(summary.shortLamports));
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
          : t.kind === "earn"
            ? earnTriggered((await earnRate()) ?? -Infinity, t.thresholdPercent ?? Infinity)
            : oddsTriggered((await below(t.levelMicroUsd)) ?? -1, t.thresholdPercent ?? 101);
      outcome[t.id] = fired ? await lock(signer, t) : "waiting";
    } else if (t.status === "locked" && t.lockedAt) {
      const odds = t.kind === "odds" ? await below(t.levelMicroUsd) : t.kind === "earn" ? await earnRate() : null;
      const timeUp = now - t.lockedAt.getTime() >= t.maxHours * 3_600_000;
      if (shouldRelease({ kind: t.kind, thresholdPercent: t.thresholdPercent, maxHours: t.maxHours, lockedAt: t.lockedAt.getTime() }, now, odds)) {
        const reason = timeUp
          ? "Its time was up, so Latch unlatched for you."
          : t.kind === "earn"
            ? "Holding the price stopped paying well, so Latch unlatched for you."
            : "The market calmed down, so Latch unlatched for you.";
        outcome[t.id] = await release(signer, t, reason);
      } else outcome[t.id] = "holding";
    }
  }
  return outcome;
}

export async function hasActiveTrigger(authority: string): Promise<boolean> {
  return (await activeTriggers(authority)).length > 0;
}
