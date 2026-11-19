import {
  QUOTE_LOTS_PER_USD,
  buildWithdrawNativeSolIx,
  fetchTrader,
  getPhoenixTraderSubaccountAddress,
  type ActiveTraderBufferAddressArray,
  type Authority,
  type GlobalTraderIndexAddressArray,
  type PerpAssetMapAddress,
  type TraderAddress,
  type WithdrawQueueAddress,
} from "@ellipsis-labs/rise";
import type { Instruction } from "@solana/kit";
import { worstSellPrice } from "@/lib/latch/quote";
import { debtMicroUsd, type UnlatchQuote, type WithdrawPlan } from "@/lib/latch/unlatch";
import { LAMPORTS_PER_SOL, divCeil } from "@/lib/latch/units";
import type { LatchPhoenixContext } from "./client";
import { buildCloseInstructions } from "./transactions";

if (QUOTE_LOTS_PER_USD !== 1_000_000n) {
  throw new Error("Phoenix quote lots are no longer micro-USD; update the Latch engine units");
}

export interface LiveAccount {
  traderAccount: TraderAddress;
  nativeSolLamports: bigint;
  quoteBalanceMicroUsd: bigint;
  debtMicroUsd: bigint;
  shortBaseLots: bigint;
  shortQuoteMicroUsd: bigint;
}

const SOL_ASSET_ID = 0n;

export interface SettlementSwap {
  transactionBase64: string;
  lamportsIn: bigint;
  minQuoteOut: bigint;
  debtMicroUsd: bigint;
}

function traderAddress(ctx: LatchPhoenixContext, authority: Authority) {
  return getPhoenixTraderSubaccountAddress({
    authority,
    traderPdaIndex: 0,
    subaccountIndex: 0,
    phoenixProgramAddress: ctx.instructions.addresses.phoenixProgramAddress,
  });
}

export async function readLiveAccount(
  ctx: LatchPhoenixContext,
  authority: Authority,
): Promise<LiveAccount> {
  const traderAccount = await traderAddress(ctx, authority);
  const trader = await fetchTrader({ client: ctx.instructions, address: traderAccount });
  const quoteBalance = BigInt(trader.state.quoteLotCollateral);
  const position = trader.positions.entries.find((entry) => BigInt(entry.key) === SOL_ASSET_ID)?.value;
  const baseLots = position ? BigInt(position.baseLotPosition) : 0n;
  return {
    traderAccount,
    nativeSolLamports: trader.nativeSolCollateral,
    quoteBalanceMicroUsd: quoteBalance,
    debtMicroUsd: debtMicroUsd(quoteBalance),
    shortBaseLots: baseLots < 0n ? -baseLots : 0n,
    shortQuoteMicroUsd: baseLots < 0n && position ? BigInt(position.virtualQuoteLotPosition) : 0n,
  };
}

export async function buildWithdrawSolInstructions(
  ctx: LatchPhoenixContext,
  authority: Authority,
  lamports: bigint,
): Promise<Instruction[]> {
  if (lamports <= 0n) return [];
  const [{ exchange }, traderAccount] = await Promise.all([
    ctx.phoenix.exchange.ready(),
    traderAddress(ctx, authority),
  ]);
  const { phoenixProgramAddress, logAuthorityAddress, globalConfigurationAddress } =
    ctx.instructions.addresses;
  const ix = buildWithdrawNativeSolIx({
    programAddress: phoenixProgramAddress,
    logAuthorityAddress,
    globalConfigurationAddress,
    trader: authority,
    traderAccount,
    destination: authority,
    perpAssetMap: exchange.perpAssetMap as PerpAssetMapAddress,
    withdrawQueue: exchange.withdrawQueue as WithdrawQueueAddress,
    globalTraderIndex: exchange.globalTraderIndex as GlobalTraderIndexAddressArray,
    activeTraderBuffer: exchange.activeTraderBuffer as ActiveTraderBufferAddressArray,
    action: { kind: "withExcess", lamports },
  });
  return [ix as Instruction];
}

export async function buildUnlatchInstructions(
  ctx: LatchPhoenixContext,
  authority: Authority,
  shortBaseLots: bigint,
  quote: UnlatchQuote,
  plan: WithdrawPlan,
): Promise<Instruction[]> {
  const [close, withdraw] = await Promise.all([
    buildCloseInstructions(ctx, { authority, shortBaseLots, quote }),
    buildWithdrawSolInstructions(ctx, authority, plan.withdrawNowLamports),
  ]);
  return [...close, ...withdraw];
}

// Asks Phoenix's API (authenticated session required) for a swap that sells
// collateral SOL for quote lots, sized from the live debt after the close.
export async function requestSettlementSwap(
  ctx: LatchPhoenixContext,
  authority: Authority,
  priceMicroUsd: bigint,
  slippageBps: number,
): Promise<SettlementSwap | null> {
  if (priceMicroUsd <= 0n) throw new RangeError("price must be positive");
  const live = await readLiveAccount(ctx, authority);
  if (live.debtMicroUsd === 0n) return null;

  const salePrice = worstSellPrice(priceMicroUsd, BigInt(slippageBps));
  if (salePrice <= 0n) throw new RangeError("slippage too large");
  const needed = divCeil(live.debtMicroUsd * LAMPORTS_PER_SOL, salePrice);
  if (needed > live.nativeSolLamports) {
    throw new Error("not enough SOL collateral left to settle the debt");
  }
  if (needed > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("swap amount too large");

  const response = await ctx.phoenix.api.collateral().buildSwapTransaction({
    authority,
    assetIn: "sol",
    assetOut: "quote",
    amountAtoms: Number(needed),
    slippageBps,
    traderSubaccountIndex: 0,
  });

  const minQuoteOut = BigInt(response.minAmountOutAtoms);
  if (minQuoteOut < live.debtMicroUsd) {
    throw new Error("settlement swap would not clear the debt at its worst price");
  }
  return {
    transactionBase64: response.transaction,
    lamportsIn: BigInt(response.swapNativeAmountInAtoms),
    minQuoteOut,
    debtMicroUsd: live.debtMicroUsd,
  };
}

export async function buildReleaseReserveInstructions(
  ctx: LatchPhoenixContext,
  authority: Authority,
): Promise<Instruction[]> {
  const live = await readLiveAccount(ctx, authority);
  if (live.debtMicroUsd > 0n) throw new Error("debt is not settled yet");
  return buildWithdrawSolInstructions(ctx, authority, live.nativeSolLamports);
}
