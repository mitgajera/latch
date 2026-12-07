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
import { debtMicroUsd, type PartialUnlatch, type UnlatchQuote, type WithdrawPlan } from "@/lib/latch/unlatch";
import type { LatchPhoenixContext } from "./client";
import { viewSolPosition, type PositionView } from "./hawkeye";
import { buildCloseInstructions, buildReduceInstructions } from "./transactions";

if (QUOTE_LOTS_PER_USD !== 1_000_000n) {
  throw new Error("Phoenix quote lots are no longer micro-USD; update the Latch engine units");
}

export interface LiveAccount {
  traderAccount: TraderAddress;
  nativeSolLamports: bigint;
  quoteBalanceMicroUsd: bigint;
  debtMicroUsd: bigint;
  position: PositionView;
  // True when the owner appointed another key (Latch's autopilot) to trade this account.
  delegated?: boolean;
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
  return {
    traderAccount,
    nativeSolLamports: trader.nativeSolCollateral,
    quoteBalanceMicroUsd: quoteBalance,
    debtMicroUsd: debtMicroUsd(quoteBalance),
    position: await viewSolPosition(ctx, traderAccount),
    delegated: String(trader.positionAuthority) !== String(trader.authority),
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

// Closes part of the latch and withdraws the SOL that part frees, in one transaction.
export async function buildPartialUnlatchInstructions(
  ctx: LatchPhoenixContext,
  authority: Authority,
  partial: PartialUnlatch,
): Promise<Instruction[]> {
  if (partial.withdrawLamports <= 0n) throw new RangeError("nothing to withdraw");
  const [close, withdraw] = await Promise.all([
    buildReduceInstructions(ctx, { authority, baseLots: partial.closeBaseLots, worstPriceMicroUsd: partial.worstPriceMicroUsd }),
    buildWithdrawSolInstructions(ctx, authority, partial.withdrawLamports),
  ]);
  return [...close, ...withdraw];
}

export async function buildReleaseReserveInstructions(
  ctx: LatchPhoenixContext,
  authority: Authority,
  live: LiveAccount,
): Promise<Instruction[]> {
  if (live.debtMicroUsd > 0n) throw new Error("debt is not settled yet");
  return buildWithdrawSolInstructions(ctx, authority, live.nativeSolLamports);
}
