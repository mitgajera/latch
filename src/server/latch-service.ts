import { PhoenixAuthClient, PhoenixAuthError, PhoenixHttpError, type Authority } from "@ellipsis-labs/rise";
import {
  appendTransactionMessageInstructions,
  compileTransaction,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Instruction,
} from "@solana/kit";
import { fundingPerDayMicroUsd } from "@/lib/latch/funding";
import { DEFAULT_HISTORY_RANGE, HISTORY_RANGES, toPricePoints, type HistoryRange } from "@/lib/latch/history";
import { resolveMarketForPosition } from "@/lib/latch/market";
import { quoteLatch } from "@/lib/latch/quote";
import { liquidationPriceMicroUsd, riskMultipleBps, safetyLevel, type Position } from "@/lib/latch/risk";
import { PARTIAL_SHARES_BPS, planPartialUnlatch, planWithdraw, quoteUnlatch } from "@/lib/latch/unlatch";
import { divCeil, formatDecimal } from "@/lib/latch/units";
import { AccountNotFoundError, SOL_SYMBOL, createLatchPhoenixContext, type LatchPhoenixContext } from "@/lib/phoenix/client";
import { entryPriceMicroUsd } from "@/lib/phoenix/hawkeye";
import { collateralHeadroom, loadLiveMarket, type LiveMarket } from "@/lib/phoenix/market";
import { assertSignedOnboarding, planOnboarding, submitOnboarding } from "@/lib/phoenix/onboarding";
import {
  SettlementLoginRequired,
  SettlementNeedsSol,
  SettlementRejected,
  SettlementTooLarge,
  assertNoOtherUserTokenAccounts,
  assertSettlementSimulation,
  assertWalletCoversSettlement,
  compileSettlement,
  planSettlement,
} from "@/lib/phoenix/settlement";
import { buildLatchInstructions } from "@/lib/phoenix/transactions";
import {
  buildPartialUnlatchInstructions,
  buildReleaseReserveInstructions,
  buildUnlatchInstructions,
  readLiveAccount,
  type LiveAccount,
} from "@/lib/phoenix/unlatch";
import { serverConfig, type ServerConfig } from "./env";
import { UserError, asUserError, asUserErrorAsync } from "./http";
import { onboardByWallet } from "./onboard-limits";
import { enforce } from "./rate-limit";

const MARKET_TTL_MS = 5_000;
const HISTORY_TTL_MS = 60_000;
const WALLET_RESERVE_LAMPORTS = 400_000n;

interface Session {
  config: ServerConfig;
  ctx: LatchPhoenixContext;
  live: LiveMarket;
}

let shared: { config: ServerConfig; ctx: LatchPhoenixContext } | null = null;
let cachedMarket: { live: LiveMarket; at: number } | null = null;
const cachedHistory = new Map<HistoryRange, { points: [number, bigint][]; at: number }>();
const loadingHistory = new Map<HistoryRange, Promise<[number, bigint][]>>();

// The one Phoenix connection, made on first use. Read-only callers (the asset picker) share it.
export function phoenixContext(): { config: ServerConfig; ctx: LatchPhoenixContext } {
  if (!shared) {
    const config = serverConfig();
    shared = { config, ctx: createLatchPhoenixContext(config.rpcUrl) };
  }
  return shared;
}

async function session(): Promise<Session> {
  const { config, ctx } = phoenixContext();
  if (!cachedMarket || Date.now() - cachedMarket.at > MARKET_TTL_MS) {
    const live = await loadLiveMarket(ctx, { builderFeeBps: config.builderFeeBps, slippageBps: config.slippageBps });
    cachedMarket = { live, at: Date.now() };
  }
  return { config, ctx, live: cachedMarket.live };
}

async function tryReadAccount(ctx: LatchPhoenixContext, authority: Authority): Promise<LiveAccount | null> {
  try {
    return await readLiveAccount(ctx, authority);
  } catch (error) {
    if (error instanceof AccountNotFoundError) return null;
    throw error;
  }
}

function shortOf(account: LiveAccount | null): bigint {
  if (!account) return 0n;
  if (account.position.baseLots > 0n) {
    throw new UserError("This Phoenix account holds a long SOL position that Latch did not open.", 409);
  }
  return -account.position.baseLots;
}

export async function unsignedTransaction(rpcUrl: string, feePayer: Authority, instructions: Instruction[]) {
  const { value } = await createSolanaRpc(rpcUrl).getLatestBlockhash().send();
  const transaction = compileTransaction(
    pipe(
      createTransactionMessage({ version: 0 }),
      (message) => setTransactionMessageFeePayer(feePayer, message),
      (message) => setTransactionMessageLifetimeUsingBlockhash(value, message),
      (message) => appendTransactionMessageInstructions(instructions, message),
    ),
  );
  return {
    transaction: getBase64EncodedWireTransaction(transaction),
    lastValidBlockHeight: value.lastValidBlockHeight,
  };
}

async function loadHistory(range: HistoryRange): Promise<[number, bigint][]> {
  const { ctx } = await session();
  const { timeframe, limit } = HISTORY_RANGES[range];
  const points = toPricePoints(await ctx.phoenix.api.candles().getCandles(SOL_SYMBOL, { timeframe, limit }));
  // An empty answer is cached too, so a quiet market does not send every request to Phoenix.
  cachedHistory.set(range, { points, at: Date.now() });
  return points;
}

export async function priceHistory(range: HistoryRange = DEFAULT_HISTORY_RANGE) {
  const cached = cachedHistory.get(range);
  if (cached && Date.now() - cached.at <= HISTORY_TTL_MS) return { points: cached.points };
  // Requests that arrive while Phoenix is being asked share that one answer.
  let pending = loadingHistory.get(range);
  if (!pending) {
    pending = loadHistory(range).finally(() => loadingHistory.delete(range));
    loadingHistory.set(range, pending);
  }
  return { points: await pending };
}

export async function marketSummary() {
  const { live } = await session();
  return {
    markPriceMicroUsd: live.markPriceMicroUsd,
    indexPriceMicroUsd: live.indexPriceMicroUsd,
    hourlyFundingRate: live.hourlyFundingRate,
    takerFeeBps: live.base.takerFeeBps,
    builderFeeBps: live.base.builderFeeBps,
    slippageBps: live.base.slippageBps,
    minimumLamports: live.base.baseLotLamports,
    globalHeadroomLamports: live.globalHeadroomLamports,
  };
}

export function latchPreview(live: LiveMarket, account: LiveAccount | null, lamports: bigint) {
  const existingSol = account?.nativeSolLamports ?? 0n;
  const existingShortLamports = shortOf(account) * live.base.baseLotLamports;
  const quote = asUserError(() =>
    quoteLatch(
      {
        lamports,
        priceMicroUsd: live.markPriceMicroUsd,
        collateralHeadroomLamports: collateralHeadroom(live, existingSol),
      },
      live.base,
    ),
  );

  const totalSol = existingSol + quote.depositLamports;
  const totalShort = existingShortLamports + quote.hedgedLamports;
  const market = resolveMarketForPosition(live.base, live.tiers, live.curve, totalSol, totalShort);
  const existingEntry = account ? entryPriceMicroUsd(account.position, live.base.baseLotLamports) : 0n;
  const position: Position = {
    collateralLamports: totalSol,
    shortLamports: totalShort,
    entryPriceMicroUsd:
      (existingShortLamports * existingEntry + quote.hedgedLamports * quote.worstPriceMicroUsd) / totalShort,
    usdcBalanceMicroUsd:
      (account?.quoteBalanceMicroUsd ?? 0n) + (account?.position.unsettledFundingMicroUsd ?? 0n) - quote.feeMicroUsd,
  };

  return {
    quote,
    needsOnboarding: account === null,
    liquidationPriceMicroUsd: liquidationPriceMicroUsd(position, market),
    safety: safetyLevel(riskMultipleBps(position, market, live.indexPriceMicroUsd)),
    fundingPerDayMicroUsd: fundingPerDayMicroUsd(quote.hedgedLamports, live.markPriceMicroUsd, live.hourlyFundingRate),
  };
}

export async function previewLatch(authority: Authority | null, lamports: bigint) {
  const { ctx, live } = await session();
  const account = authority ? await tryReadAccount(ctx, authority) : null;
  return latchPreview(live, account, lamports);
}

// First-time setup of the user's Phoenix account, paid by the user. Phoenix co-signs on submit.
export async function onboardingTransaction(authority: Authority) {
  const { config, ctx } = await session();
  if (await tryReadAccount(ctx, authority)) return { step: "ready" as const };
  const plan = await planOnboarding(ctx, authority);
  if (!plan.needed) return { step: "ready" as const };
  return { step: "sign" as const, ...(await unsignedTransaction(config.rpcUrl, authority, plan.instructions)) };
}

export async function submitOnboardingTransaction(authority: Authority, signedTransaction: string) {
  const { ctx } = await session();
  await asUserErrorAsync(() =>
    assertSignedOnboarding(signedTransaction, authority, ctx.instructions.addresses.phoenixProgramAddress),
  );
  // Only now is it proven this wallet asked, so only now does it spend that wallet's allowance.
  enforce(onboardByWallet, `wallet:${authority}`);
  try {
    return { signature: await submitOnboarding(ctx, authority, signedTransaction) };
  } catch (error) {
    // Phoenix may have broadcast before failing to answer, so a retry could pay for setup twice.
    console.error(error);
    throw new UserError(
      "Phoenix did not confirm your setup. It may still go through, so wait a minute and reload before trying again.",
      502,
    );
  }
}

export async function latchTransaction(authority: Authority, lamports: bigint) {
  const { config, ctx, live } = await session();
  const account = await tryReadAccount(ctx, authority);
  if (!account) return { step: "onboard" as const };

  const preview = latchPreview(live, account, lamports);
  const balance = (await createSolanaRpc(config.rpcUrl).getBalance(authority).send()).value;
  if (balance < preview.quote.depositLamports + WALLET_RESERVE_LAMPORTS) {
    throw new UserError("Keep about 0.0004 SOL in your wallet for network fees and account rent.", 422);
  }
  const instructions = await buildLatchInstructions(ctx, authority, preview.quote);
  return { step: "sign" as const, preview, ...(await unsignedTransaction(config.rpcUrl, authority, instructions)) };
}

export function unlatchPlan(live: LiveMarket, account: LiveAccount, shortBaseLots: bigint, bufferBps: bigint) {
  const shortLamports = shortBaseLots * live.base.baseLotLamports;
  const market = resolveMarketForPosition(live.base, live.tiers, live.curve, account.nativeSolLamports, shortLamports);
  const position: Position = {
    collateralLamports: account.nativeSolLamports,
    shortLamports,
    entryPriceMicroUsd: entryPriceMicroUsd(account.position, live.base.baseLotLamports),
    usdcBalanceMicroUsd: account.quoteBalanceMicroUsd,
  };
  const quote = quoteUnlatch(position, live.markPriceMicroUsd, account.position.unsettledFundingMicroUsd, market);
  const plan = planWithdraw(quote, account.nativeSolLamports, live.indexPriceMicroUsd, market, bufferBps);
  return { quote, plan };
}

// Part of the latch, closed at the current price. The position includes unsettled funding, as the
// liquidation price does.
export function partialUnlatchPlan(live: LiveMarket, account: LiveAccount, shortBaseLots: bigint, shareBps: bigint, bufferBps: bigint) {
  const position: Position = {
    collateralLamports: account.nativeSolLamports,
    shortLamports: shortBaseLots * live.base.baseLotLamports,
    entryPriceMicroUsd: entryPriceMicroUsd(account.position, live.base.baseLotLamports),
    usdcBalanceMicroUsd: account.quoteBalanceMicroUsd + account.position.unsettledFundingMicroUsd,
  };
  return planPartialUnlatch(
    position,
    live.base.baseLotLamports,
    shareBps,
    { markMicroUsd: live.markPriceMicroUsd, indexMicroUsd: live.indexPriceMicroUsd },
    bufferBps,
    (collateral, short) => resolveMarketForPosition(live.base, live.tiers, live.curve, collateral, short),
  );
}

function partialSummary(live: LiveMarket, account: LiveAccount, shortBaseLots: bigint, bufferBps: bigint) {
  return PARTIAL_SHARES_BPS.flatMap((shareBps) => {
    const plan = partialUnlatchPlan(live, account, shortBaseLots, shareBps, bufferBps);
    if (!plan) return [];
    return [
      {
        shareBps,
        closeLamports: plan.closeLamports,
        withdrawLamports: plan.withdrawLamports,
        feeMicroUsd: plan.feeMicroUsd,
        remainingShortLamports: plan.remaining.shortLamports,
        remainingHeldValueMicroUsd: (plan.remaining.shortLamports * plan.remaining.entryPriceMicroUsd) / 1_000_000_000n,
      },
    ];
  });
}

export function summarizeAccount(live: LiveMarket, account: LiveAccount | null, bufferBps: bigint) {
  if (!account) return { status: "new" as const };
  const shortBaseLots = shortOf(account);

  if (shortBaseLots === 0n) {
    if (account.debtMicroUsd > 0n) return { status: "settling" as const, debtMicroUsd: account.debtMicroUsd };
    if (account.nativeSolLamports > 0n) return { status: "reserve" as const, reserveLamports: account.nativeSolLamports, autopilot: account.delegated === true };
    if (account.quoteBalanceMicroUsd > 0n) return { status: "cash" as const, usdcMicroUsd: account.quoteBalanceMicroUsd };
    return { status: "empty" as const };
  }

  const shortLamports = shortBaseLots * live.base.baseLotLamports;
  const entry = entryPriceMicroUsd(account.position, live.base.baseLotLamports);
  const market = resolveMarketForPosition(live.base, live.tiers, live.curve, account.nativeSolLamports, shortLamports);
  const position: Position = {
    collateralLamports: account.nativeSolLamports,
    shortLamports,
    entryPriceMicroUsd: entry,
    usdcBalanceMicroUsd: account.quoteBalanceMicroUsd + account.position.unsettledFundingMicroUsd,
  };
  const { quote, plan } = unlatchPlan(live, account, shortBaseLots, bufferBps);

  return {
    status: "latched" as const,
    shortLamports,
    collateralLamports: account.nativeSolLamports,
    entryPriceMicroUsd: entry,
    heldValueMicroUsd: (shortLamports * entry) / 1_000_000_000n,
    unsettledFundingMicroUsd: account.position.unsettledFundingMicroUsd,
    fundingPerDayMicroUsd: fundingPerDayMicroUsd(shortLamports, live.markPriceMicroUsd, live.hourlyFundingRate),
    liquidationPriceMicroUsd: liquidationPriceMicroUsd(position, market),
    safety: safetyLevel(riskMultipleBps(position, market, live.indexPriceMicroUsd)),
    unlatch: { quote, plan, partials: partialSummary(live, account, shortBaseLots, bufferBps) },
  };
}

export async function accountSummary(authority: Authority) {
  const { config, ctx, live } = await session();
  const [account, balance] = await Promise.all([
    tryReadAccount(ctx, authority),
    createSolanaRpc(config.rpcUrl).getBalance(authority).send(),
  ]);
  return { walletLamports: balance.value, ...summarizeAccount(live, account, config.reserveBufferBps) };
}

// Rounded up to 0.0001 SOL so the amount asked for is always enough.
export function addSolMessage(neededLamports: bigint, walletLamports: bigint): string {
  const short = divCeil(neededLamports - walletLamports, 100_000n) * 100_000n;
  return `Add at least ${formatDecimal(short, 9)} SOL to your wallet to cover the network fee and a one-time account fee, then try again.`;
}

// A signature from the user's wallet over Phoenix's own login message, sent back after "login-needed".
export interface PhoenixSignIn {
  nonceId: string;
  signature: string;
}

const PHOENIX_AUTH_TIMEOUT_MS = 6_000;

// Phoenix's auth client waits out rate limits on its own; capped here so a slow answer cannot hold a
// server function for long.
function phoenixAuthCall<T>(work: (auth: PhoenixAuthClient) => Promise<T>, ctx: LatchPhoenixContext): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Phoenix sign-in took too long")), PHOENIX_AUTH_TIMEOUT_MS);
  });
  return Promise.race([work(new PhoenixAuthClient({ apiUrl: ctx.apiUrl, timeout: PHOENIX_AUTH_TIMEOUT_MS })), late]).finally(() =>
    clearTimeout(timer),
  );
}

// Signs the user in to Phoenix for this one request. The session lives only in this function call: it
// is not stored, logged or returned to the browser.
async function phoenixAccessToken(ctx: LatchPhoenixContext, authority: Authority, signIn: PhoenixSignIn): Promise<string> {
  try {
    const session = await phoenixAuthCall((auth) => auth.loginWithWalletSignature(authority, signIn.signature, signIn.nonceId), ctx);
    return session.accessToken;
  } catch (error) {
    const status = error instanceof PhoenixAuthError || error instanceof PhoenixHttpError ? error.status : undefined;
    // Only Phoenix turning the signature down is a refused sign-in; anything else is Phoenix being busy.
    if (status === 400 || status === 401 || status === 403) {
      throw new UserError("Phoenix did not accept the sign-in. Nothing was sent. Please try again.", 409);
    }
    // Never the error itself: a response that failed to parse could hold session data.
    console.error("Phoenix sign-in failed", { status, code: error instanceof PhoenixAuthError ? error.code : undefined });
    throw new UserError("Phoenix is busy right now. Nothing was sent. Please try again in a minute.", 503);
  }
}

// Phoenix's login message for this wallet, for the browser to check and the wallet to sign. Null when
// Phoenix cannot give one right now; the browser then says so instead of asking for a signature.
async function phoenixSignInChallenge(ctx: LatchPhoenixContext, authority: Authority) {
  try {
    const nonce = await phoenixAuthCall((auth) => auth.getWalletNonce(authority), ctx);
    return { nonceId: nonce.nonce_id, message: nonce.message };
  } catch (error) {
    console.error(error);
    return null;
  }
}

// After an unlatch leaves a USDC debt, one transaction sells just enough of the remaining SOL to clear
// it and withdraws the rest to the wallet. It is simulated before the user is asked to sign.
async function settlementTransaction(
  config: ServerConfig,
  ctx: LatchPhoenixContext,
  live: LiveMarket,
  authority: Authority,
  account: LiveAccount,
  signIn?: PhoenixSignIn,
) {
  try {
    const token = signIn ? await phoenixAccessToken(ctx, authority, signIn) : undefined;
    const plan = await asUserErrorAsync(
      () => planSettlement(ctx, authority, account, live.markPriceMicroUsd, config.slippageBps, token),
      409,
    );
    const rpc = createSolanaRpc(config.rpcUrl);
    await assertNoOtherUserTokenAccounts(rpc, authority, plan.writableAccounts);
    await assertWalletCoversSettlement(rpc, authority, plan);
    const built = await compileSettlement(rpc, authority, plan);
    await assertSettlementSimulation(
      rpc,
      authority,
      built.transaction,
      plan.withdrawLamports,
      plan.tokenAccounts,
      plan.writableAccounts,
      { createdAccounts: plan.createdAccounts, priorityFeeLamports: plan.priorityFeeLamports },
    );
    return { step: "sign" as const, ...built };
  } catch (error) {
    if (error instanceof SettlementLoginRequired) {
      // Asked even with a fresh sign-in: Phoenix refused it, so tell the user rather than ask again in a loop.
      if (signIn) throw new UserError("Phoenix did not accept the sign-in. Nothing was sent. Please try again.", 409);
      return { step: "login-needed" as const, challenge: await phoenixSignInChallenge(ctx, authority) };
    }
    if (error instanceof SettlementNeedsSol) throw new UserError(addSolMessage(error.neededLamports, error.walletLamports), 422);
    if (error instanceof SettlementTooLarge || error instanceof SettlementRejected) {
      console.error(error);
      throw new UserError("Phoenix could not prepare the last step right now. Your SOL is safe. Try again in a few minutes.", 503);
    }
    throw error;
  }
}

// `shareBps` below 10 000 unlatches that share of the latch; anything else unlatches all of it.
export async function unlatchTransaction(authority: Authority, signIn?: PhoenixSignIn, shareBps?: bigint) {
  const { config, ctx, live } = await session();
  const account = await tryReadAccount(ctx, authority);
  if (!account) return { step: "nothing" as const };
  const shortBaseLots = shortOf(account);

  if (shortBaseLots === 0n) {
    if (account.debtMicroUsd > 0n) return settlementTransaction(config, ctx, live, authority, account, signIn);
    if (account.nativeSolLamports === 0n) return { step: "nothing" as const };
    const instructions = await buildReleaseReserveInstructions(ctx, authority, account);
    return { step: "sign" as const, ...(await unsignedTransaction(config.rpcUrl, authority, instructions)) };
  }

  if (shareBps !== undefined && shareBps < 10_000n) {
    const partial = partialUnlatchPlan(live, account, shortBaseLots, shareBps, config.reserveBufferBps);
    if (!partial) throw new UserError("That share cannot be split off right now. Unlatch all of it, or pick another share.", 409);
    const instructions = await buildPartialUnlatchInstructions(ctx, authority, partial);
    return {
      step: "sign" as const,
      partial: {
        shareBps: partial.shareBps,
        closeLamports: partial.closeLamports,
        withdrawLamports: partial.withdrawLamports,
        feeMicroUsd: partial.feeMicroUsd,
      },
      ...(await unsignedTransaction(config.rpcUrl, authority, instructions)),
    };
  }

  const { quote, plan } = unlatchPlan(live, account, shortBaseLots, config.reserveBufferBps);
  const instructions = await buildUnlatchInstructions(ctx, authority, shortBaseLots, quote, plan);
  return { step: "sign" as const, quote, plan, ...(await unsignedTransaction(config.rpcUrl, authority, instructions)) };
}
