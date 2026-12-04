import type { Authority } from "@ellipsis-labs/rise";
import { GUARD_HOURS, guardTriggered, yearlyPercent, type HourlyRate } from "@/lib/latch/guard";
import { SOL_SYMBOL } from "@/lib/phoenix/client";
import { UserError } from "@/server/http";
import { RateLimiter, enforce } from "@/server/rate-limit";
import { accountSummary, phoenixContext, unlatchTransaction } from "@/server/latch-service";
import { requireOwner } from "./privy-auth";
import { signAndSend, signerConfig } from "./privy-signer";
import { qstashConfig, upsertSchedule } from "./qstash";
import { enabledGuards, getGuard, guardActed, setGuard, shieldStoreConfigured } from "./store";
import { isPermanent, signerOn, traderAccountOf } from "./shield-service";

// Earnings guard: once an hour, read Phoenix's hourly rates. If latched SOL has been paying instead of
// earning for the whole recent window, unlatch every wallet that turned the guard on, through the same
// policy-limited signer Event Shield uses. Each guard acts once and then turns itself off.

const SCHEDULE_ID = "latch-earnings-guard";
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
    triggeredNow: guardTriggered(rates),
  };
}

export async function toggleGuard(request: Request, authority: Authority, enabled: boolean) {
  const owner = await requireOwner(request, authority);
  if (!owner.embedded) throw new UserError("The earnings guard runs on Latch wallets.", 409);
  const { signer, queue } = ready();
  enforce(toggleByWallet, `wallet:${authority}`);
  if (enabled && !(await signerOn(signer, authority, await traderAccountOf(authority)))) {
    throw new UserError("Turn on Event Shield for this wallet first, then the guard can unlatch for you.", 409);
  }
  if (enabled) await upsertSchedule(queue, SCHEDULE_ID, guardCallbackUrl(), "7 * * * *");
  const guard = await setGuard(authority, enabled);
  return { enabled: guard.enabled };
}

// One hourly pass. Returns what happened per wallet, for the logs.
export async function runGuard(): Promise<Record<string, string>> {
  const signer = signerConfig();
  if (!signer) throw new Error("signer not configured");
  const rates = await recentRates();
  if (!guardTriggered(rates)) return { triggered: "no" };
  const hour = Math.max(...rates.map((r) => r.timestamp));
  const outcome: Record<string, string> = { triggered: "yes" };
  for (const guard of await enabledGuards()) {
    const authority = guard.authority as Authority;
    try {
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
