import { lamportsToSolInput, microToUsdInput, solToLamports, usdToMicro } from "./format";

const LAMPORTS_PER_SOL = 1_000_000_000n;
const MICRO_PER_USD = 1_000_000n;

// One step of the amount field, up or down: 0.1 SOL (1 SOL with shift) or $1 ($10 with shift). An amount
// between steps moves to the next step in that direction, and it never goes below zero.
export function stepAmount(text: string, unit: "sol" | "usd", direction: 1 | -1, large = false): string {
  const scale = unit === "sol" ? LAMPORTS_PER_SOL : MICRO_PER_USD;
  const step = unit === "sol" ? (large ? scale : scale / 10n) : large ? scale * 10n : scale;
  const current = (unit === "sol" ? solToLamports(text) : usdToMicro(text)) ?? 0n;
  const onGrid = current % step === 0n;
  let next: bigint;
  if (direction === 1) next = (current / step + 1n) * step;
  else next = onGrid ? current - step : (current / step) * step;
  if (next < 0n) next = 0n;
  return unit === "sol" ? lamportsToSolInput(next) : microToUsdInput(next);
}
