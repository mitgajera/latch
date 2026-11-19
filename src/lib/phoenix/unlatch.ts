import {
  buildWithdrawNativeSolIx,
  getPhoenixTraderSubaccountAddress,
  type ActiveTraderBufferAddressArray,
  type Authority,
  type GlobalTraderIndexAddressArray,
  type PerpAssetMapAddress,
  type WithdrawQueueAddress,
} from "@ellipsis-labs/rise";
import type { Instruction } from "@solana/kit";
import type { UnlatchQuote, WithdrawPlan } from "@/lib/latch/unlatch";
import type { LatchPhoenixContext } from "./client";
import { buildCloseInstructions } from "./transactions";

export interface SettlementSwap {
  transactionBase64: string;
  lamportsIn: bigint;
  minQuoteOut: bigint;
}

export async function buildWithdrawSolInstructions(
  ctx: LatchPhoenixContext,
  authority: Authority,
  lamports: bigint,
): Promise<Instruction[]> {
  if (lamports <= 0n) return [];
  const { exchange } = await ctx.phoenix.exchange.ready();
  const traderAccount = await getPhoenixTraderSubaccountAddress({
    authority,
    traderPdaIndex: 0,
    subaccountIndex: 0,
    phoenixProgramAddress: ctx.instructions.addresses.phoenixProgramAddress,
  });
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

// Asks Phoenix's API (authenticated session required) to build a swap that sells
// collateral SOL for the quote token, enough to clear the debt left after closing.
export async function requestSettlementSwap(
  ctx: LatchPhoenixContext,
  authority: Authority,
  quote: UnlatchQuote,
  slippageBps: number,
): Promise<SettlementSwap | null> {
  const debt = quote.netUsdcMicroUsd < 0n ? -quote.netUsdcMicroUsd : 0n;
  if (debt === 0n) return null;
  if (quote.lamportsSold > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("swap amount too large");
  }

  const response = await ctx.phoenix.api.collateral().buildSwapTransaction({
    authority,
    assetIn: "sol",
    assetOut: "quote",
    amountAtoms: Number(quote.lamportsSold),
    slippageBps,
    traderSubaccountIndex: 0,
  });

  const minQuoteOut = BigInt(response.minAmountOutAtoms);
  if (minQuoteOut < debt) {
    throw new Error("settlement swap would not clear the debt at its worst price");
  }
  return {
    transactionBase64: response.transaction,
    lamportsIn: BigInt(response.swapNativeAmountInAtoms),
    minQuoteOut,
  };
}
