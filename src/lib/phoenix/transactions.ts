import {
  MarginType,
  Side,
  buildNativeSolDepositFlow,
  buildPlaceMarketOrderFlow,
  orderPriceUsdToTicksWithMarketParams,
  type Authority,
  type BaseLots,
  type Symbol,
} from "@ellipsis-labs/rise";
import type { Instruction } from "@solana/kit";
import type { LatchQuote } from "@/lib/latch/quote";
import type { UnlatchQuote } from "@/lib/latch/unlatch";
import { formatDecimal } from "@/lib/latch/units";
import { SOL_SYMBOL, type LatchPhoenixContext } from "./client";

const CROSS_ACCOUNT = 0;

export interface CloseTransactionInput {
  authority: Authority;
  shortBaseLots: bigint;
  quote: UnlatchQuote;
}

async function priceLimitTicks(ctx: LatchPhoenixContext, priceMicroUsd: bigint, side: Side) {
  const snapshot = await ctx.phoenix.exchange.ready();
  const market = snapshot.markets.find((candidate) => candidate.symbol === SOL_SYMBOL);
  if (!market) throw new Error(`Phoenix market ${SOL_SYMBOL} not found`);
  return orderPriceUsdToTicksWithMarketParams(
    formatDecimal(priceMicroUsd, 6),
    { tickSize: market.tickSize, baseLotsDecimals: market.baseLotsDecimals },
    side,
  );
}

export async function buildLatchInstructions(
  ctx: LatchPhoenixContext,
  authority: Authority,
  quote: LatchQuote,
): Promise<Instruction[]> {
  if (quote.baseLots <= 0n) throw new RangeError("nothing to latch");

  const minPriceTicks = await priceLimitTicks(ctx, quote.worstPriceMicroUsd, Side.Ask);
  const [deposit, short] = await Promise.all([
    buildNativeSolDepositFlow({ authority, lamports: quote.depositLamports }, ctx.instructions),
    buildPlaceMarketOrderFlow(
      {
        authority,
        symbol: SOL_SYMBOL as Symbol,
        side: Side.Ask,
        numBaseLots: quote.baseLots as BaseLots,
        marginType: MarginType.Cross,
        subaccountIndex: CROSS_ACCOUNT,
        priceInTicksLimit: minPriceTicks,
        minBaseLotsToFill: quote.baseLots as BaseLots,
      },
      ctx.instructions,
    ),
  ]);

  return [...deposit.instructions, ...short.instructions] as Instruction[];
}

export async function buildCloseInstructions(
  ctx: LatchPhoenixContext,
  input: CloseTransactionInput,
): Promise<Instruction[]> {
  if (input.shortBaseLots <= 0n) throw new RangeError("no position to close");
  return buildReduceInstructions(ctx, { authority: input.authority, baseLots: input.shortBaseLots, worstPriceMicroUsd: input.quote.worstPriceMicroUsd });
}

// A reduce-only buy of exactly `baseLots`, filled in full at no worse than the given price or not at all.
export async function buildReduceInstructions(
  ctx: LatchPhoenixContext,
  input: { authority: Authority; baseLots: bigint; worstPriceMicroUsd: bigint },
): Promise<Instruction[]> {
  if (input.baseLots <= 0n) throw new RangeError("no position to close");

  const maxPriceTicks = await priceLimitTicks(ctx, input.worstPriceMicroUsd, Side.Bid);
  const close = await buildPlaceMarketOrderFlow(
    {
      authority: input.authority,
      symbol: SOL_SYMBOL as Symbol,
      side: Side.Bid,
      numBaseLots: input.baseLots as BaseLots,
      marginType: MarginType.Cross,
      subaccountIndex: CROSS_ACCOUNT,
      isReduceOnly: true,
      priceInTicksLimit: maxPriceTicks,
      minBaseLotsToFill: input.baseLots as BaseLots,
    },
    ctx.instructions,
  );

  return close.instructions as Instruction[];
}
