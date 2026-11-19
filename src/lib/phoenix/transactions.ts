import {
  MarginType,
  Side,
  buildNativeSolDepositFlow,
  buildPlaceMarketOrderFlow,
  type Authority,
  type BaseLots,
  type Symbol,
  type Ticks,
} from "@ellipsis-labs/rise";
import type { Instruction } from "@solana/kit";
import type { LatchQuote } from "@/lib/latch/quote";
import { SOL_SYMBOL, type LatchPhoenixContext } from "./client";

const CROSS_ACCOUNT = 0;

export interface LatchTransactionInput {
  authority: Authority;
  quote: LatchQuote;
  minPriceTicks: Ticks;
}

export interface CloseTransactionInput {
  authority: Authority;
  shortBaseLots: bigint;
  maxPriceTicks: Ticks;
}

export async function buildLatchInstructions(
  ctx: LatchPhoenixContext,
  input: LatchTransactionInput,
): Promise<Instruction[]> {
  if (input.quote.baseLots <= 0n) throw new RangeError("nothing to latch");

  const deposit = await buildNativeSolDepositFlow(
    { authority: input.authority, lamports: input.quote.depositLamports },
    ctx.instructions,
  );
  const short = await buildPlaceMarketOrderFlow(
    {
      authority: input.authority,
      symbol: SOL_SYMBOL as Symbol,
      side: Side.Ask,
      numBaseLots: input.quote.baseLots as BaseLots,
      marginType: MarginType.Cross,
      subaccountIndex: CROSS_ACCOUNT,
      priceInTicksLimit: input.minPriceTicks,
      minBaseLotsToFill: input.quote.baseLots as BaseLots,
    },
    ctx.instructions,
  );

  return [...deposit.instructions, ...short.instructions] as Instruction[];
}

export async function buildCloseInstructions(
  ctx: LatchPhoenixContext,
  input: CloseTransactionInput,
): Promise<Instruction[]> {
  if (input.shortBaseLots <= 0n) throw new RangeError("no position to close");

  const close = await buildPlaceMarketOrderFlow(
    {
      authority: input.authority,
      symbol: SOL_SYMBOL as Symbol,
      side: Side.Bid,
      numBaseLots: input.shortBaseLots as BaseLots,
      marginType: MarginType.Cross,
      subaccountIndex: CROSS_ACCOUNT,
      isReduceOnly: true,
      priceInTicksLimit: input.maxPriceTicks,
      minBaseLotsToFill: input.shortBaseLots as BaseLots,
    },
    ctx.instructions,
  );

  return close.instructions as Instruction[];
}
