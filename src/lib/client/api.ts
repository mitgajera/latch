import type { HistoryRange } from "@/lib/latch/history";
import type { StakeTokenId } from "@/lib/staking/tokens";
import type { PhoenixSignInChallenge } from "@/lib/phoenix/sign-in";

type Amount = string;

export interface MarketSummary {
  markPriceMicroUsd: Amount;
  indexPriceMicroUsd: Amount;
  hourlyFundingRate: Amount;
  takerFeeBps: Amount;
  builderFeeBps: Amount;
  slippageBps: Amount;
  minimumLamports: Amount;
  globalHeadroomLamports: Amount;
}

export interface LatchPreview {
  quote: {
    depositLamports: Amount;
    hedgedLamports: Amount;
    unhedgedLamports: Amount;
    baseLots: Amount;
    worstPriceMicroUsd: Amount;
    lockedValueMicroUsd: Amount;
    feeMicroUsd: Amount;
  };
  needsOnboarding: boolean;
  liquidationPriceMicroUsd: Amount | null;
  safety: Safety;
  fundingPerDayMicroUsd: Amount;
}

export type Safety = "safe" | "watch" | "danger";

export interface UnlatchQuote {
  worstPriceMicroUsd: Amount;
  pnlMicroUsd: Amount;
  feeMicroUsd: Amount;
  netUsdcMicroUsd: Amount;
  lamportsSold: Amount;
  solReturnedLamports: Amount;
  usdcReturnedMicroUsd: Amount;
  shortfallMicroUsd: Amount;
}

export type AccountSummary =
  | { status: "new" | "empty" }
  | { status: "settling"; debtMicroUsd: Amount }
  | { status: "reserve"; reserveLamports: Amount; autopilot?: boolean }
  | { status: "cash"; usdcMicroUsd: Amount }
  | {
      status: "latched";
      shortLamports: Amount;
      collateralLamports: Amount;
      entryPriceMicroUsd: Amount;
      heldValueMicroUsd: Amount;
      unsettledFundingMicroUsd: Amount;
      fundingPerDayMicroUsd: Amount;
      liquidationPriceMicroUsd: Amount | null;
      safety: Safety;
      unlatch: { quote: UnlatchQuote; plan: { withdrawNowLamports: Amount; reserveLamports: Amount }; partials?: PartialUnlatch[] };
    };

// Part of a latch, as the server would unlatch it now: the share (out of 10 000), the SOL that comes back,
// the fee, and what stays latched.
export interface PartialUnlatch {
  shareBps: Amount;
  closeLamports: Amount;
  withdrawLamports: Amount;
  feeMicroUsd: Amount;
  remainingShortLamports: Amount;
  remainingHeldValueMicroUsd: Amount;
}

export interface Region {
  country: string | null;
  restricted: boolean;
}

export type { HistoryRange };

// Candle closes as [time in ms, micro-USD], oldest first.
export interface History {
  points: [number, Amount][];
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error ?? "Request failed", response.status);
  return data as T;
}

interface UnsignedTransaction {
  transaction: string;
  lastValidBlockHeight: Amount;
}

export type LatchTransaction = { step: "onboard" } | ({ step: "sign"; preview: LatchPreview } & UnsignedTransaction);

// The rebuilt quote may be signed only if it deposits the same SOL, locks at least as much and its
// worst-case price is no worse than the quote the user is looking at.
export function quoteStillHolds(shown: LatchPreview["quote"], fresh: LatchPreview["quote"]): boolean {
  return (
    BigInt(fresh.depositLamports) === BigInt(shown.depositLamports) &&
    BigInt(fresh.hedgedLamports) >= BigInt(shown.hedgedLamports) &&
    BigInt(fresh.worstPriceMicroUsd) >= BigInt(shown.worstPriceMicroUsd)
  );
}

export type OnboardTransaction = { step: "ready" } | ({ step: "sign" } & UnsignedTransaction);

export interface WithdrawTransaction {
  transaction: string;
  lamports: Amount;
  feeLamports: Amount;
  // True when no account exists at the destination right now (it may have held SOL before), so this send opens it.
  newAddress: boolean;
}

// A leftover fee is now settled by a "sign" transaction too. "settle" is no longer sent by the server and
// stays only until every caller stops checking for it. "login-needed": Phoenix wants the wallet signed in
// before it builds the settlement swap; `challenge` is Phoenix's login message to sign, or null when
// Phoenix could not give one.
export type UnlatchTransaction =
  | { step: "nothing" }
  | { step: "settle"; debtMicroUsd: Amount }
  | { step: "login-needed"; challenge: PhoenixSignInChallenge | null }
  | ({ step: "sign"; partial?: Pick<PartialUnlatch, "shareBps" | "closeLamports" | "withdrawLamports" | "feeMicroUsd"> } & UnsignedTransaction);

export interface PhoenixSignIn {
  nonceId: string;
  signature: string;
}

// One staked SOL token in the user's wallet. `pool` is its own on-chain rate and `valueLamports` what the
// holding is worth at it, both null when the rate could not be read. `yearlyRate` is a fraction, or null.
export interface StakedToken {
  id: StakeTokenId;
  symbol: string;
  atoms: Amount;
  valueLamports: Amount | null;
  pool: { totalLamports: Amount; poolTokenSupply: Amount } | null;
  yearlyRate: number | null;
}

export interface StakingSummary {
  walletLamports: Amount;
  stakeableLamports: Amount;
  reserveLamports: Amount;
  minStakeLamports: Amount;
  unstakeAllowanceBps: Amount;
  stakedLamports: Amount;
  tokens: StakedToken[];
}

export type StakeDirection = "stake" | "unstake";

export interface StakeTransaction extends UnsignedTransaction {
  direction: StakeDirection;
  token: StakeTokenId;
  amountIn: Amount;
  minOut: Amount;
  minOutLamports: Amount;
  feeLamports: Amount;
}

export const api = {
  market: () => call<MarketSummary>("/api/market"),
  history: (range?: HistoryRange) => call<History>(range ? `/api/history?range=${range}` : "/api/history"),
  region: () => call<Region>("/api/region"),
  account: (authority: string) => call<AccountSummary & { walletLamports: Amount }>("/api/account", { authority }),
  preview: (lamports: bigint, authority: string | null, signal?: AbortSignal) =>
    call<LatchPreview>(
      "/api/latch/preview",
      authority ? { lamports: lamports.toString(), authority } : { lamports: lamports.toString() },
      signal,
    ),
  latchTransaction: (authority: string, lamports: bigint) =>
    call<LatchTransaction>("/api/latch/transaction", { authority, lamports: lamports.toString() }),
  unlatchTransaction: (authority: string, phoenixSignIn?: PhoenixSignIn) =>
    call<UnlatchTransaction>("/api/unlatch/transaction", phoenixSignIn ? { authority, phoenixSignIn } : { authority }),
  partialUnlatchTransaction: (authority: string, shareBps: bigint) =>
    call<UnlatchTransaction>("/api/unlatch/transaction", { authority, shareBps: shareBps.toString() }),
  withdrawTransaction: (authority: string, destination: string, lamports: bigint) =>
    call<WithdrawTransaction>("/api/withdraw/transaction", { authority, destination, lamports: lamports.toString() }),
  onboardTransaction: (authority: string) => call<OnboardTransaction>("/api/onboard/transaction", { authority }),
  submitOnboarding: (authority: string, transaction: string) =>
    call<{ signature: string }>("/api/onboard/submit", { authority, transaction }),
  staking: (authority: string) => call<StakingSummary>("/api/stake", { authority }),
  stakeYields: () => call<{ tokens: { id: StakeTokenId; yearlyRate: number | null }[] }>("/api/stake/rates"),
  // `amount`: lamports to stake, or token atoms to unstake.
  stakeTransaction: (authority: string, direction: StakeDirection, token: StakeTokenId, amount: bigint) =>
    call<StakeTransaction>("/api/stake/transaction", { authority, direction, token, amount: amount.toString() }),
};
