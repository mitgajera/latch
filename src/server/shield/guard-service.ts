import type { Authority } from "@ellipsis-labs/rise";
import { GUARD_HOURS, guardTriggered, yearlyPercent, type HourlyRate } from "@/lib/latch/guard";
import { SOL_SYMBOL } from "@/lib/phoenix/client";
import { UserError } from "@/server/http";
import { RateLimiter, enforce } from "@/server/rate-limit";
import { accountSummary, phoenixContext, unlatchTransaction } from "@/server/latch-service";
import { requireOwner } from "./privy-auth";
import { signAndSend, signerConfig } from "./privy-signer";
import { qstashConfig, upsertSchedule } from "./qstash";
import { createSolanaRpc, type Signature } from "@solana/kit";
import { activeShields, activeTriggers, enabledGuards, getGuard, guardActed, setGuard, shieldStoreConfigured, touchGuard } from "./store";
import { isPermanent, signerOn, traderAccountOf } from "./shield-service";

// Earnings guard: once an hour, read Phoenix's hourly rates. If latched SOL has been paying instead of
// earning for the whole recent window, unlatch every wallet that turned the guard on, through the same
// policy-limited signer Event Shield uses. Each guard acts once and then turns itself off.

const SCHEDULE_ID = "latch-earnings-guard";
const RUN_BUDGET_MS = 40_000;

async function confirmed(signature: string): Promise<boolean> {
  const { config } = phoenixContext();
  const rpc = createSolanaRpc(config.rpcUrl);
  for (let i = 0; i < 8; i += 1) {
    const { value } = await rpc.getSignatureStatuses([signature as Signature]).send();
    const status = value[0];
    if (status?.err) return false;
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") return true;
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
  return false;
}
const toggleByWallet = new RateLimiter(20, 3_600_000);

export function guardCallbackUrl() {
  const origin = process.env.LATCH_PUBLIC_URL ?? "https://latch-two-tau.vercel.app";
  return `${origin.replace(/\/$/, "")}/api/guard/run`;
}

export async function recentRates(limit = GUARD_HOURS * 2): Promise<HourlyRate[]> {
  const { ctx } = phoenixContext();
  const history = await ctx.phoenix.api.funding().getFundingRateHistory(SOL_SYMBOL, { limit });
  return history.rates
    .map((point) => {
      const raw = point as { timestamp: number | string; fundingRatePercentage?: string; fundingRatePercent?: number | string };
      return { timestamp: Number(raw.timestamp), percentPerHour: Number(raw.fundingRatePercentage ?? raw.fundingRatePercent) };
    })
    .filter((r) => Number.isFinite(r.timestamp) && Number.isFinite(r.percentPerHour));
}

function ready() {
  const signer = signerConfig();
  const queue = qstashConfig();
  if (!signer || !queue || !shieldStoreConfigured()) throw new UserError("The earnings guard is not available right now.", 503);
  return { signer, queue };
}

export async function guardOverview(request: Request, authority: Authority) {
  const owner = await requireOwner(request, authority);
  const { signer } = ready();
  const rates = await recentRates();
  const latest = rates.at(-1);
  let signerReady = false;
  if (owner.embedded) {
    try {
      signerReady = Boolean(await signerOn(signer, authority, await traderAccountOf(authority)));
    } catch {
      signerReady = false;
    }
  }
  const guard = await getGuard(authority);
  return {
    embedded: owner.embedded,
    signerReady,
    enabled: guard?.enabled ?? false,
    note: guard?.note ?? null,
    lastSignature: guard?.lastSignature ?? null,
    yearlyPercentNow: latest ? yearlyPercent(latest.percentPerHour) : null,
    triggeredNow: guardTriggered(rates, Math.floor(Date.now() / 1000)),
  };
}

export async function toggleGuard(request: Request, authority: Authority, enabled: boolean) {
  const owner = await requireOwner(request, authority);
  // Turning the guard off always works, whatever else is configured.
  if (!enabled) return { enabled: (await setGuard(authority, false)).enabled };
  if (!owner.embedded) throw new UserError("The earnings guard runs on Latch wallets.", 409);
  const { signer, queue } = ready();
  enforce(toggleByWallet, `wallet:${authority}`);
  if (!(await signerOn(signer, authority, await traderAccountOf(authority)))) {
    throw new UserError("Turn on Event Shield for this wallet first, then the guard can unlatch for you.", 409);
  }
  await upsertSchedule(queue, SCHEDULE_ID, guardCallbackUrl(), "7 * * * *");
  const guard = await setGuard(authority, true);
  return { enabled: guard.enabled };
}

// One hourly pass. Returns what happened per wallet, for the logs.
export async function runGuard(): Promise<Record<string, string>> {
  const signer = signerConfig();
  if (!signer) throw new Error("signer not configured");
  const rates = await recentRates();
  if (!guardTriggered(rates, Math.floor(Date.now() / 1000))) return { triggered: "no" };
  const hour = Math.max(...rates.map((r) => r.timestamp));
  const outcome: Record<string, string> = { triggered: "yes" };
  const started = Date.now();
  for (const guard of await enabledGuards()) {
    // Leave room to finish inside the function's time limit; the rest go first next hour.
    if (Date.now() - started > RUN_BUDGET_MS) break;
    const authority = guard.authority as Authority;
    await touchGuard(authority);
    try {
      // An Event Shield in progress owns this latch through its announcement.
      if (
        (await activeShields(authority)).some((s) => s.status !== "scheduled") ||
        (await activeTriggers(authority)).some((t) => t.status !== "armed")
      ) {
        outcome[authority] = "shield in progress";
        continue;
      }
      const summary = await accountSummary(authority);
      if (summary.status !== "latched") {
        outcome[authority] = "not latched";
        continue;
      }
      const walletId = await signerOn(signer, authority, await traderAccountOf(authority));
      if (!walletId) {
        await guardActed(authority, "Latched SOL was paying, but Event Shield is off for this wallet. Unlatch from the app.", null);
        outcome[authority] = "no signer";
        continue;
      }
      const built = await unlatchTransaction(authority);
      if (built.step !== "sign" || !("quote" in built)) {
        outcome[authority] = "nothing to sign";
        continue;
      }
      const signature = await signAndSend(signer, walletId, built.transaction, `guard-${authority}-${hour}`);
      // Only a confirmed unlatch turns the guard off; otherwise it tries again next hour.
      if (!(await confirmed(signature))) {
        outcome[authority] = "not confirmed";
        continue;
      }
      await guardActed(authority, "Latched SOL kept paying for six hours, so Latch unlatched it for you.", signature);
      outcome[authority] = "unlatched";
    } catch (error) {
      console.error("guard unlatch failed", authority, error);
      if (isPermanent(error)) await guardActed(authority, "The guard could not unlatch. Unlatch from the app.", null);
      outcome[authority] = "error";
    }
  }
  return outcome;
}
