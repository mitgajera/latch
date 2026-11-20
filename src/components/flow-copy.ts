import { abs, hasPrice, sol, usd } from "@/lib/client/format";

// Plain sentences for the review and done steps. Kept pure so the wording is testable.

// Earning per day, or the honest cost when holding the price is costing money right now.
export function dailyLine(perDayMicroUsd: string): { label: string; value: string } {
  const costing = BigInt(perDayMicroUsd) < 0n;
  return {
    label: costing ? "Costing per day" : "Earning per day",
    value: `about ${usd(abs(perDayMicroUsd))} a day`,
  };
}

// When the latch would be at risk. Without a usable price there is no point at which it is at risk.
export function riskLine(liquidationPriceMicroUsd: string | null, safetyText: string): string {
  return hasPrice(liquidationPriceMicroUsd)
    ? `Only if SOL passes ${usd(liquidationPriceMicroUsd, { cents: false })}`
    : safetyText;
}

// The SOL still to come back after the last fee settles, or null when nothing is held back.
export function reserveSol(reserveLamports: string): string | null {
  return BigInt(reserveLamports) > 0n ? `about ${sol(reserveLamports, 3)} SOL` : null;
}

export function solscanTx(signature: string): string {
  return `https://solscan.io/tx/${signature}`;
}
