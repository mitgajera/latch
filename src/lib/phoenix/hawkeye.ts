import {
  buildHawkeyeViewMarginForAssetIx,
  decodeHawkeyeReturnData,
  encodeHawkeyeSimulationTransaction,
  type ActiveTraderBufferAddressArray,
  type GlobalTraderIndexAddressArray,
  type PerpAssetMapAddress,
  type TraderAddress,
} from "@ellipsis-labs/rise";
import { createSolanaRpc, getBase64Encoder, type Base64EncodedWireTransaction } from "@solana/kit";
import { SOL_SYMBOL, type LatchPhoenixContext } from "./client";

export interface PositionView {
  baseLots: bigint;
  entryPriceQuoteLotsPerBaseLot: bigint;
  unsettledFundingMicroUsd: bigint;
}

export function entryPriceMicroUsd(view: PositionView, baseLotLamports: bigint): bigint {
  return (view.entryPriceQuoteLotsPerBaseLot * 1_000_000_000n) / baseLotLamports;
}

// Simulates Phoenix's Hawkeye view program for the SOL position, so entry price
// and unsettled funding come from Phoenix's own margin engine.
export async function viewSolPosition(
  ctx: LatchPhoenixContext,
  traderAccount: TraderAddress,
): Promise<PositionView> {
  const snapshot = await ctx.phoenix.exchange.ready();
  const market = snapshot.markets.find((candidate) => candidate.symbol === SOL_SYMBOL);
  if (!market) throw new Error(`Phoenix market ${SOL_SYMBOL} not found`);

  const instruction = buildHawkeyeViewMarginForAssetIx({
    phoenixProgramAddress: ctx.instructions.addresses.phoenixProgramAddress,
    globalConfigurationAddress: ctx.instructions.addresses.globalConfigurationAddress,
    globalTraderIndex: snapshot.exchange.globalTraderIndex as GlobalTraderIndexAddressArray,
    activeTraderBuffer: snapshot.exchange.activeTraderBuffer as ActiveTraderBufferAddressArray,
    perpAssetMap: snapshot.exchange.perpAssetMap as PerpAssetMapAddress,
    traderAccount,
    assetId: market.assetId,
  });

  const rpc = createSolanaRpc(ctx.rpcUrl);
  const { value: blockhash } = await rpc.getLatestBlockhash().send();
  const wire = encodeHawkeyeSimulationTransaction({
    instruction,
    blockhash: blockhash.blockhash,
    lastValidBlockHeight: blockhash.lastValidBlockHeight,
  }) as Base64EncodedWireTransaction;
  const { value } = await rpc
    .simulateTransaction(wire, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true })
    .send();
  if (value.err) throw new Error(`Hawkeye view failed: ${JSON.stringify(value.err, (_k, v) => (typeof v === "bigint" ? String(v) : v))}`);
  const data = value.returnData?.data?.[0];
  if (!data) throw new Error("Hawkeye view returned no data");

  const decoded = decodeHawkeyeReturnData(Uint8Array.from(getBase64Encoder().encode(data)));
  if (decoded.kind !== "view_margin_for_asset") throw new Error(`unexpected Hawkeye return kind: ${decoded.kind}`);
  return {
    baseLots: decoded.baseLots,
    entryPriceQuoteLotsPerBaseLot: decoded.entryPriceQuoteLotsPerBaseLot,
    unsettledFundingMicroUsd: decoded.unsettledFundingQuoteLots,
  };
}
