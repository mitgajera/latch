// Odds Shield, Price Shield and Earn Autopilot: latch when the market turns (or when holding the price
// pays well), unlatch when it calms or time runs out. Pure rules here; the server reads data and acts.

export type TriggerKind = "odds" | "price" | "earn";

export const DROP_CHOICES = [3, 5, 8, 10] as const;
export const ODDS_CHOICES = [25, 40, 60] as const;
export const MAX_HOURS_CHOICES = [6, 24, 72] as const;
// Earn Autopilot: latch when the recent hourly earnings average above this yearly rate.
export const EARN_CHOICES = [8, 10, 15] as const;
// And let go once they average this yearly rate or less.
export const EARN_FLOOR_PERCENT = 4;
// Hours averaged, so one noisy hour neither latches nor releases.
export const EARN_WINDOW_HOURS = 3;
// An earning latch is held at least this long before a low rate may release it.
export const EARN_MIN_HOLD_MS = 2 * 3_600_000;
// Earn Autopilot stays latched up to a week, then lets go and ends; the owner turns it on again to go on.
export const EARN_MAX_HOURS = 168;
// The odds must fall this many points under the threshold before an odds latch lets go, so a market
// hovering at the line does not latch and unlatch every few minutes.
export const CALM_MARGIN_POINTS = 15;
// An odds latch is held at least this long before calm odds may release it.
export const MIN_HOLD_MS = 30 * 60_000;

// The price level a drop of `dropPercent` from `priceMicroUsd` reaches, rounded down to the cent.
export function levelBelow(priceMicroUsd: bigint, dropPercent: number): bigint {
  const level = (priceMicroUsd * BigInt(100 - dropPercent)) / 100n;
  return (level / 10_000n) * 10_000n;
}

// Kalshi's daily SOL markets price "at or above the strike"; the chance of closing below is the rest.
export function belowPercent(atOrAbovePercent: number): number {
  return Math.min(100, Math.max(0, 100 - atOrAbovePercent));
}

export function oddsTriggered(below: number, threshold: number): boolean {
  return below >= threshold;
}

export function oddsCalm(below: number, threshold: number): boolean {
  return below <= threshold - CALM_MARGIN_POINTS;
}

export function priceTriggered(markMicroUsd: bigint, levelMicroUsd: bigint): boolean {
  return markMicroUsd > 0n && markMicroUsd <= levelMicroUsd;
}

// The average yearly rate of the last `hours` settled hours, or null without a full, fresh window.
export function recentYearly(rates: readonly { timestamp: number; yearlyPercent: number }[], nowSeconds: number, hours = EARN_WINDOW_HOURS): number | null {
  const recent = [...rates].sort((a, b) => a.timestamp - b.timestamp).slice(-hours);
  if (recent.length < hours) return null;
  if (nowSeconds - recent[recent.length - 1].timestamp > 2 * 3600) return null;
  // An unbroken window: a missing hour would stretch "the last three hours" further back.
  if (recent.some((r, i) => i > 0 && r.timestamp - recent[i - 1].timestamp > 5400)) return null;
  return recent.reduce((sum, r) => sum + r.yearlyPercent, 0) / hours;
}

export function earnTriggered(yearly: number, threshold: number): boolean {
  return yearly >= threshold;
}

export function earnCalm(yearly: number): boolean {
  return yearly <= EARN_FLOOR_PERCENT;
}

export interface HeldTrigger {
  kind: TriggerKind;
  thresholdPercent: number | null;
  maxHours: number;
  lockedAt: number;
}

// Whether a latched trigger should now unlatch: its time is up, or the market has calmed after the
// minimum hold. `signal` is the odds of closing below (odds) or the recent yearly rate (earn); null
// when it could not be read, and then only time decides.
export function shouldRelease(trigger: HeldTrigger, now: number, signal: number | null): boolean {
  if (now - trigger.lockedAt >= trigger.maxHours * 3_600_000) return true;
  if (signal === null) return false;
  if (trigger.kind === "earn") return now - trigger.lockedAt >= EARN_MIN_HOLD_MS && earnCalm(signal);
  if (trigger.kind !== "odds" || trigger.thresholdPercent === null) return false;
  return now - trigger.lockedAt >= MIN_HOLD_MS && oddsCalm(signal, trigger.thresholdPercent);
}
