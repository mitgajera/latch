import type { StakeToken } from "./tokens";
import { WRAPPED_SOL_MINT, type JupiterSwapInstructions, type StakeDirection } from "./swap";

// Jupiter's free swap API, asked with plain fetch: a quote, then the instructions for that quote. Nothing
// here is trusted: the quote is only checked for the obvious, and the instructions go through
// assertStakeSwap and a simulation before the user sees them.

export const JUPITER_SWAP_API = "https://lite-api.jup.ag/swap/v1";
const TIMEOUT_MS = 8_000;
// Keeps the route small enough to fit one transaction alongside Latch's own compute budget.
const MAX_ACCOUNTS = 40;

export interface JupiterQuote {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: string;
  slippageBps: number;
  platformFee?: unknown;
  [key: string]: unknown;
}

export class JupiterUnavailable extends Error {}

type Fetcher = typeof fetch;

async function ask<T>(fetcher: Fetcher, url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetcher(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    throw new JupiterUnavailable("Jupiter did not answer", { cause: error });
  }
  if (!response.ok) throw new JupiterUnavailable(`Jupiter answered HTTP ${response.status}`);
  return (await response.json()) as T;
}

export function swapMints(direction: StakeDirection, tokenMint: string) {
  return direction === "stake" ? { inputMint: WRAPPED_SOL_MINT, outputMint: tokenMint } : { inputMint: tokenMint, outputMint: WRAPPED_SOL_MINT };
}

export function assertQuote(quote: JupiterQuote, direction: StakeDirection, tokenMint: string, amountIn: bigint): void {
  const { inputMint, outputMint } = swapMints(direction, tokenMint);
  if (quote.inputMint !== inputMint || quote.outputMint !== outputMint) throw new Error("Jupiter quoted a different pair");
  if (quote.swapMode !== "ExactIn" || quote.inAmount !== amountIn.toString()) throw new Error("Jupiter quoted a different amount");
  if (quote.platformFee) throw new Error("Jupiter quoted a platform fee");
  if (!/^\d+$/.test(String(quote.outAmount))) throw new Error("Jupiter quote has no amount out");
}

export async function fetchStakeSwap(
  direction: StakeDirection,
  tokenMint: string,
  authority: string,
  amountIn: bigint,
  slippageBps: bigint,
  fetcher: Fetcher = fetch,
  apiUrl = JUPITER_SWAP_API,
): Promise<{ quote: JupiterQuote; instructions: JupiterSwapInstructions }> {
  const { inputMint, outputMint } = swapMints(direction, tokenMint);
  const params = new URLSearchParams({
    inputMint,
    outputMint,
    amount: amountIn.toString(),
    slippageBps: slippageBps.toString(),
    swapMode: "ExactIn",
    // One hop, SOL straight to the token or back. A route through another token can make the user's
    // wallet open an account for that token, which the swap checks refuse.
    onlyDirectRoutes: "true",
    maxAccounts: String(MAX_ACCOUNTS),
  });
  const quote = await ask<JupiterQuote>(fetcher, `${apiUrl}/quote?${params}`);
  assertQuote(quote, direction, tokenMint, amountIn);
  const instructions = await ask<JupiterSwapInstructions>(fetcher, `${apiUrl}/swap-instructions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey: authority,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 100_000, priorityLevel: "medium" } },
    }),
  });
  return { quote, instructions };
}

export const YIELDS_API = "https://yields.llama.fi/chart";
// A yield older than this is stale, and none is shown.
const MAX_YIELD_AGE_MS = 3 * 24 * 60 * 60_000;

// The token's latest staking yield from DefiLlama, as a fraction (0.052 is 5.2%). Null when it cannot be
// read, is stale, or is not a believable staking rate.
export async function fetchYearlyRate(token: StakeToken, fetcher: Fetcher = fetch, now = Date.now()): Promise<number | null> {
  try {
    const response = await fetcher(`${YIELDS_API}/${token.yieldPool}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return null;
    const body = (await response.json()) as { data?: { timestamp?: string; apyBase?: number | null; apy?: number | null }[] };
    const latest = body.data?.at(-1);
    const percent = latest?.apyBase || latest?.apy;
    const at = Date.parse(String(latest?.timestamp));
    if (typeof percent !== "number" || !Number.isFinite(percent) || percent <= 0 || percent >= 50) return null;
    if (!(now - at < MAX_YIELD_AGE_MS)) return null;
    return percent / 100;
  } catch {
    return null;
  }
}
