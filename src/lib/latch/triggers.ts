// Odds Shield and Price Shield: latch when the market turns, unlatch when it calms or time runs out.
// Pure rules here; the server reads the odds and price and acts.

export type TriggerKind = "odds" | "price";

export const DROP_CHOICES = [3, 5, 8, 10] as const;
export const ODDS_CHOICES = [25, 40, 60] as const;
export const MAX_HOURS_CHOICES = [6, 24, 72] as const;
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

export interface HeldTrigger {
  kind: TriggerKind;
  thresholdPercent: number | null;
  maxHours: number;
  lockedAt: number;
}

// Whether a latched trigger should now unlatch: its time is up, or for odds, the market has calmed
// after the minimum hold. `below` is null when the odds could not be read; then only time decides.
export function shouldRelease(trigger: HeldTrigger, now: number, below: number | null): boolean {
  if (now - trigger.lockedAt >= trigger.maxHours * 3_600_000) return true;
  if (trigger.kind !== "odds" || below === null || trigger.thresholdPercent === null) return false;
  return now - trigger.lockedAt >= MIN_HOLD_MS && oddsCalm(below, trigger.thresholdPercent);
}
