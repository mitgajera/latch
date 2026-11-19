import { Side, orderPriceUsdToTicksWithMarketParams, type Authority } from "@ellipsis-labs/rise";
import {
  appendTransactionMessageInstructions,
  compileTransaction,
  createSolanaRpc,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import { quoteLatch } from "../src/lib/latch/quote";
import { createLatchPhoenixContext, SOL_SYMBOL } from "../src/lib/phoenix/client";
import { buildCloseInstructions, buildLatchInstructions } from "../src/lib/phoenix/transactions";

const rpcUrl = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";

async function main() {
  const ctx = createLatchPhoenixContext(rpcUrl);
  const market = await ctx.phoenix.api.markets().getMarket(SOL_SYMBOL);
  const signer = await generateKeyPairSigner();
  const authority = signer.address as Authority;
  const tickParams = { tickSize: market.tickSize, baseLotsDecimals: market.baseLotsDecimals };

  const quote = quoteLatch(
    { lamports: 500_000_000n, priceMicroUsd: 73_000_000n, collateralHeadroomLamports: 500_000_000n },
    {
      baseLotLamports: 10n ** BigInt(9 - market.baseLotsDecimals),
      maxLeverage: 25n,
      maintenanceBps: 5_000n,
      collateralWeightBps: 8_000n,
      takerFeeBps: 4n,
      builderFeeBps: 0n,
      conversionDiscountBps: 150n,
      slippageBps: 50n,
    },
  );

  const latch = await buildLatchInstructions(ctx, {
    authority,
    quote,
    minPriceTicks: orderPriceUsdToTicksWithMarketParams("72.635", tickParams, Side.Ask),
  });
  const close = await buildCloseInstructions(ctx, {
    authority,
    shortBaseLots: quote.baseLots,
    maxPriceTicks: orderPriceUsdToTicksWithMarketParams("73.365", tickParams, Side.Bid),
  });

  const { value: blockhash } = await createSolanaRpc(rpcUrl).getLatestBlockhash().send();
  for (const [label, ixs] of [["latch", latch], ["close", close]] as const) {
    const tx = compileTransaction(
      pipe(
        createTransactionMessage({ version: 0 }),
        (m) => setTransactionMessageFeePayer(authority, m),
        (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
        (m) => appendTransactionMessageInstructions(ixs, m),
      ),
    );
    const bytes = Buffer.from(getBase64EncodedWireTransaction(tx), "base64").length;
    console.log(`${label}: ${ixs.length} instructions, ${bytes} of 1232 bytes`);
  }
  ctx.phoenix.dispose();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
