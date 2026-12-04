import { JITOSOL_MINT } from "./pool";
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

export function swapMints(direction: StakeDirection) {
  return direction === "stake" ? { inputMint: WRAPPED_SOL_MINT, outputMint: JITOSOL_MINT } : { inputMint: JITOSOL_MINT, outputMint: WRAPPED_SOL_MINT };
}

export function assertQuote(quote: JupiterQuote, direction: StakeDirection, amountIn: bigint): void {
  const { inputMint, outputMint } = swapMints(direction);
  if (quote.inputMint !== inputMint || quote.outputMint !== outputMint) throw new Error("Jupiter quoted a different pair");
  if (quote.swapMode !== "ExactIn" || quote.inAmount !== amountIn.toString()) throw new Error("Jupiter quoted a different amount");
  if (quote.platformFee) throw new Error("Jupiter quoted a platform fee");
  if (!/^\d+$/.test(String(quote.outAmount))) throw new Error("Jupiter quote has no amount out");
}

export async function fetchStakeSwap(
  direction: StakeDirection,
  authority: string,
  amountIn: bigint,
  slippageBps: bigint,
  fetcher: Fetcher = fetch,
  apiUrl = JUPITER_SWAP_API,
): Promise<{ quote: JupiterQuote; instructions: JupiterSwapInstructions }> {
  const { inputMint, outputMint } = swapMints(direction);
  const params = new URLSearchParams({
    inputMint,
    outputMint,
    amount: amountIn.toString(),
    slippageBps: slippageBps.toString(),
    swapMode: "ExactIn",
    restrictIntermediateTokens: "true",
    maxAccounts: String(MAX_ACCOUNTS),
  });
  const quote = await ask<JupiterQuote>(fetcher, `${apiUrl}/quote?${params}`);
  assertQuote(quote, direction, amountIn);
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

// Jito's own figure for the pool's yearly rate, as a fraction (0.049 is 4.9%). Null when it cannot be read.
export async function fetchJitoYearlyRate(fetcher: Fetcher = fetch): Promise<number | null> {
  try {
    const stats = await ask<{ apy?: { data: number }[] }>(fetcher, "https://kobe.mainnet.jito.network/api/v1/stake_pool_stats");
    const latest = stats.apy?.at(-1)?.data;
    return typeof latest === "number" && Number.isFinite(latest) && latest > 0 && latest < 0.5 ? latest : null;
  } catch {
    return null;
  }
}
