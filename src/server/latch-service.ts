import type { Authority } from "@ellipsis-labs/rise";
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
import { resolveMarketForPosition } from "@/lib/latch/market";
import { quoteLatch } from "@/lib/latch/quote";
import { liquidationPriceMicroUsd, riskMultipleBps, safetyLevel } from "@/lib/latch/risk";
import { planWithdraw, quoteUnlatch } from "@/lib/latch/unlatch";
import { LAMPORTS_PER_SOL } from "@/lib/latch/units";
import { AccountNotFoundError, createLatchPhoenixContext, type LatchPhoenixContext } from "@/lib/phoenix/client";
import { collateralHeadroom, loadLiveMarket, type LiveMarket } from "@/lib/phoenix/market";
import { buildLatchInstructions } from "@/lib/phoenix/transactions";
import {
  buildReleaseReserveInstructions,
  buildUnlatchInstructions,
  readLiveAccount,
  type LiveAccount,
} from "@/lib/phoenix/unlatch";
import { serverConfig, type ServerConfig } from "./env";

interface Session {
  config: ServerConfig;
  ctx: LatchPhoenixContext;
  live: LiveMarket;
}

async function openSession(): Promise<Session> {
  const config = serverConfig();
  const ctx = createLatchPhoenixContext(config.rpcUrl);
  const live = await loadLiveMarket(ctx, {
    builderFeeBps: config.builderFeeBps,
    slippageBps: config.slippageBps,
  });
  return { config, ctx, live };
}

async function withSession<T>(work: (session: Session) => Promise<T>): Promise<T> {
  const session = await openSession();
  try {
    return await work(session);
  } finally {
    session.ctx.phoenix.dispose();
  }
}

async function tryReadAccount(ctx: LatchPhoenixContext, authority: Authority): Promise<LiveAccount | null> {
  try {
    return await readLiveAccount(ctx, authority);
  } catch (error) {
    if (error instanceof AccountNotFoundError) return null;
    throw error;
  }
}

async function unsignedTransaction(rpcUrl: string, feePayer: Authority, instructions: Instruction[]) {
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

export function marketSummary() {
  return withSession(async ({ live }) => ({
    markPriceMicroUsd: live.markPriceMicroUsd,
    indexPriceMicroUsd: live.indexPriceMicroUsd,
    hourlyFundingRate: live.hourlyFundingRate,
    takerFeeBps: live.base.takerFeeBps,
    builderFeeBps: live.base.builderFeeBps,
    slippageBps: live.base.slippageBps,
    minimumLamports: live.base.baseLotLamports,
    globalHeadroomLamports: live.globalHeadroomLamports,
  }));
}

function latchPreview(live: LiveMarket, account: LiveAccount | null, lamports: bigint) {
  const existingSol = account?.nativeSolLamports ?? 0n;
  const existingShortLamports = (account?.shortBaseLots ?? 0n) * live.base.baseLotLamports;
  const headroom = collateralHeadroom(live, existingSol);
  const sizing = quoteLatch(
    { lamports, priceMicroUsd: live.markPriceMicroUsd, collateralHeadroomLamports: headroom },
    live.base,
  );
  const totalSol = existingSol + sizing.depositLamports;
  const totalShort = existingShortLamports + sizing.hedgedLamports;
  const market = resolveMarketForPosition(live.base, live.tiers, live.curve, totalSol, totalShort);
  const quote = quoteLatch(
    { lamports, priceMicroUsd: live.markPriceMicroUsd, collateralHeadroomLamports: headroom },
    market,
  );

  const newQuoteValue = (quote.hedgedLamports * quote.worstPriceMicroUsd) / LAMPORTS_PER_SOL;
  const entryPriceMicroUsd =
    ((account?.shortQuoteMicroUsd ?? 0n) + newQuoteValue) * LAMPORTS_PER_SOL / totalShort;
  const position = {
    collateralLamports: totalSol,
    shortLamports: totalShort,
    entryPriceMicroUsd,
    usdcBalanceMicroUsd: (account?.quoteBalanceMicroUsd ?? 0n) - quote.feeMicroUsd,
  };
  const multiple = riskMultipleBps(position, market, live.indexPriceMicroUsd);

  return {
    quote,
    needsOnboarding: account === null,
    liquidationPriceMicroUsd: liquidationPriceMicroUsd(position, market),
    safety: safetyLevel(multiple),
    fundingPerDayMicroUsd: fundingPerDayMicroUsd(quote.hedgedLamports, live.markPriceMicroUsd, live.hourlyFundingRate),
  };
}

export function previewLatch(authority: Authority | null, lamports: bigint) {
  return withSession(async ({ ctx, live }) => {
    const account = authority ? await tryReadAccount(ctx, authority) : null;
    return latchPreview(live, account, lamports);
  });
}

export function latchTransaction(authority: Authority, lamports: bigint) {
  return withSession(async ({ config, ctx, live }) => {
    const account = await tryReadAccount(ctx, authority);
    if (!account) return { step: "onboard" as const };
    const preview = latchPreview(live, account, lamports);
    const instructions = await buildLatchInstructions(ctx, authority, preview.quote);
    return { step: "sign" as const, preview, ...(await unsignedTransaction(config.rpcUrl, authority, instructions)) };
  });
}

export function unlatchTransaction(authority: Authority) {
  return withSession(async ({ config, ctx, live }) => {
    const account = await tryReadAccount(ctx, authority);
    if (!account) return { step: "nothing" as const };

    if (account.shortBaseLots === 0n) {
      if (account.debtMicroUsd > 0n) return { step: "settle" as const, debtMicroUsd: account.debtMicroUsd };
      if (account.nativeSolLamports === 0n) return { step: "nothing" as const };
      const instructions = await buildReleaseReserveInstructions(ctx, authority);
      return { step: "sign" as const, ...(await unsignedTransaction(config.rpcUrl, authority, instructions)) };
    }

    const shortLamports = account.shortBaseLots * live.base.baseLotLamports;
    const market = resolveMarketForPosition(live.base, live.tiers, live.curve, account.nativeSolLamports, shortLamports);
    const position = {
      collateralLamports: account.nativeSolLamports,
      shortLamports,
      entryPriceMicroUsd: (account.shortQuoteMicroUsd * LAMPORTS_PER_SOL) / shortLamports,
      usdcBalanceMicroUsd: account.quoteBalanceMicroUsd,
    };
    const quote = quoteUnlatch(position, live.markPriceMicroUsd, 0n, market);
    const plan = planWithdraw(quote, account.nativeSolLamports, live.indexPriceMicroUsd, market, config.reserveBufferBps);
    const instructions = await buildUnlatchInstructions(ctx, authority, account.shortBaseLots, quote, plan);
    return {
      step: "sign" as const,
      quote,
      plan,
      ...(await unsignedTransaction(config.rpcUrl, authority, instructions)),
    };
  });
}
