import {
  MarginType,
  Side,
  TraderPreferenceToggleTarget,
  buildDelegateTraderIx,
  buildNativeSolDepositFlow,
  buildPlaceMarketOrderFlow,
  buildUpdateTraderPreferenceBitsIx,
  fetchTrader,
  getPhoenixTraderSubaccountAddress,
  orderPriceUsdToTicksWithMarketParams,
  type Authority,
  type BaseLots,
  type Symbol,
} from "@ellipsis-labs/rise";
import type { Address, Instruction } from "@solana/kit";
import { formatDecimal } from "@/lib/latch/units";
import { AccountNotFoundError, SOL_SYMBOL, type LatchPhoenixContext } from "./client";

// Autopilot for any wallet. The user keeps their SOL in their own Phoenix account and appoints Latch's
// automation key as the account's position authority, which may place orders but, per Phoenix, can
// never withdraw. Delegate swaps stay switched off, so the key cannot move value through Phoenix's
// swap route either. Only the owner can deposit, withdraw, or change the position authority.

const CROSS_ACCOUNT = 0;

export interface Delegation {
  traderAccount: Address;
  positionAuthority: string;
  swapDisabled: boolean;
  nativeSolLamports: bigint;
}

export async function traderAccountFor(ctx: LatchPhoenixContext, authority: Authority) {
  return getPhoenixTraderSubaccountAddress({
    authority,
    traderPdaIndex: 0,
    subaccountIndex: CROSS_ACCOUNT,
    phoenixProgramAddress: ctx.instructions.addresses.phoenixProgramAddress,
  });
}

export async function readDelegation(ctx: LatchPhoenixContext, authority: Authority): Promise<Delegation | null> {
  const traderAccount = await traderAccountFor(ctx, authority);
  try {
    const trader = await fetchTrader({ client: ctx.instructions, address: traderAccount });
    return {
      traderAccount,
      positionAuthority: String(trader.positionAuthority),
      swapDisabled: trader.disablePositionAuthoritySwap,
      nativeSolLamports: trader.nativeSolCollateral,
    };
  } catch (error) {
    // Only a missing account means "not set up"; a network error must not read as "autopilot off".
    if (error instanceof AccountNotFoundError) return null;
    throw error;
  }
}

// Whether this wallet has handed trading to `keeper` with delegate swaps off: autopilot may run.
export function autopilotActive(delegation: Delegation | null, keeper: string): boolean {
  return Boolean(delegation && delegation.positionAuthority === keeper && delegation.swapDisabled);
}

// What the owner signs to turn autopilot on: put SOL in their Phoenix account (if any), switch
// delegate swaps off, and appoint the automation key. Steps already in place are left out.
export async function buildAutopilotSetup(
  ctx: LatchPhoenixContext,
  authority: Authority,
  keeper: Address,
  depositLamports: bigint,
  current: Delegation,
): Promise<Instruction[]> {
  const out: Instruction[] = [];
  if (depositLamports > 0n) {
    const deposit = await buildNativeSolDepositFlow({ authority, lamports: depositLamports }, ctx.instructions);
    out.push(...(deposit.instructions as Instruction[]));
  }
  if (!current.swapDisabled) {
    out.push(
      buildUpdateTraderPreferenceBitsIx({
        traderWallet: authority,
        traderAccount: current.traderAccount as never,
        toggles: [{ target: TraderPreferenceToggleTarget.PositionAuthoritySwap, set: false }],
      }) as unknown as Instruction,
    );
  }
  if (current.positionAuthority !== keeper) {
    out.push(buildDelegateTraderIx({ traderWallet: authority, traderAccount: current.traderAccount as never, newPositionAuthority: keeper }) as unknown as Instruction);
  }
  return out;
}

// What the owner signs to turn autopilot off: hand the position authority back to themselves.
export function buildAutopilotRevoke(authority: Authority, traderAccount: Address): Instruction[] {
  return [buildDelegateTraderIx({ traderWallet: authority, traderAccount: traderAccount as never, newPositionAuthority: authority }) as unknown as Instruction];
}

// An order the automation key signs for the owner's account: open (Ask) or close (Bid, reduce-only)
// the latch, filled in full or not at all within `worstPriceMicroUsd`.
export async function buildDelegatedOrder(
  ctx: LatchPhoenixContext,
  authority: Authority,
  keeper: Authority,
  side: "open" | "close",
  baseLots: bigint,
  worstPriceMicroUsd: bigint,
): Promise<Instruction[]> {
  if (baseLots <= 0n) throw new RangeError("nothing to trade");
  const snapshot = await ctx.phoenix.exchange.ready();
  const market = snapshot.markets.find((m) => m.symbol === SOL_SYMBOL);
  if (!market) throw new Error(`Phoenix market ${SOL_SYMBOL} not found`);
  const orderSide = side === "open" ? Side.Ask : Side.Bid;
  const ticks = orderPriceUsdToTicksWithMarketParams(
    formatDecimal(worstPriceMicroUsd, 6),
    { tickSize: market.tickSize, baseLotsDecimals: market.baseLotsDecimals },
    orderSide,
  );
  const flow = await buildPlaceMarketOrderFlow(
    {
      authority,
      positionAuthority: keeper,
      symbol: SOL_SYMBOL as Symbol,
      side: orderSide,
      numBaseLots: baseLots as BaseLots,
      marginType: MarginType.Cross,
      subaccountIndex: CROSS_ACCOUNT,
      isReduceOnly: side === "close",
      priceInTicksLimit: ticks,
      minBaseLotsToFill: baseLots as BaseLots,
    },
    ctx.instructions,
  );
  return flow.instructions as Instruction[];
}
