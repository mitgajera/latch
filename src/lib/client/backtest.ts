// The Event Shield backtest as /api/backtest sends it: bigints arrive as strings.

export interface BacktestRowJson {
  eventId: string;
  kind: "rates" | "inflation";
  at: number;
  lockAt: number;
  unlockAt: number;
  lockPriceMicroUsd: string;
  unlockPriceMicroUsd: string;
  changeBps: string;
  keptMicroUsd: string;
  plainMicroUsd: string;
  swingMicroUsd: string;
  feesMicroUsd: string;
  earningsMicroUsd: string | null;
}

export interface BacktestJson {
  lamports: string;
  asOf: number;
  feeBps: string;
  candleMinutes: number;
  leadMinutes: number;
  holdAfterMinutes: number;
  rows: BacktestRowJson[];
  totals: {
    events: number;
    swingsAvoidedMicroUsd: string;
    netMicroUsd: string;
    feesMicroUsd: string;
    earningsMicroUsd: string;
    costMicroUsd: string;
    earningsMissing: number;
  };
}

export async function fetchBacktest(lamports: bigint, signal?: AbortSignal): Promise<BacktestJson> {
  const response = await fetch(`/api/backtest?amount=${lamports}`, { signal });
  if (!response.ok) throw new Error(`backtest failed: ${response.status}`);
  return (await response.json()) as BacktestJson;
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

// "the last 2 rate decisions and 3 inflation reports", "the last rate decision".
export function momentsPhrase(rows: readonly Pick<BacktestRowJson, "kind">[]): string {
  const rates = rows.filter((row) => row.kind === "rates").length;
  const inflation = rows.length - rates;
  if (rows.length === 1) return rates ? "the last rate decision" : "the last inflation report";
  const parts = [
    rates ? count(rates, "rate decision", "rate decisions") : null,
    inflation ? count(inflation, "inflation report", "inflation reports") : null,
  ].filter(Boolean);
  return `the last ${parts.join(" and ")}`;
}

// A fee rate in basis points as a percent, to two places: 5 bps is "0.05%".
export function feePercent(bps: bigint | string): string {
  const value = BigInt(bps);
  return `${value / 100n}.${(value % 100n).toString().padStart(2, "0")}%`;
}
