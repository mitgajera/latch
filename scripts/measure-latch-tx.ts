import type { Authority } from "@ellipsis-labs/rise";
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
  type Instruction,
} from "@solana/kit";
import type { MarketParams } from "../src/lib/latch/market";
import { quoteLatch } from "../src/lib/latch/quote";
import { planWithdraw, quoteUnlatch } from "../src/lib/latch/unlatch";
import { createLatchPhoenixContext } from "../src/lib/phoenix/client";
import { buildCloseInstructions, buildLatchInstructions } from "../src/lib/phoenix/transactions";
import { buildUnlatchInstructions } from "../src/lib/phoenix/unlatch";

const rpcUrl = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const PRICE = 73_000_000n;

const market: MarketParams = {
  baseLotLamports: 10_000_000n,
  maxLeverage: 25n,
  maintenanceBps: 5_000n,
  collateralWeightBps: 8_000n,
  takerFeeBps: 4n,
  builderFeeBps: 0n,
  conversionDiscountBps: 150n,
  slippageBps: 50n,
};

async function main() {
  const ctx = createLatchPhoenixContext(rpcUrl);
  const authority = (await generateKeyPairSigner()).address as Authority;

  const quote = quoteLatch(
    { lamports: 500_000_000n, priceMicroUsd: PRICE, collateralHeadroomLamports: 500_000_000n },
    market,
  );
  const unlatch = quoteUnlatch(
    {
      collateralLamports: quote.depositLamports,
      shortLamports: quote.hedgedLamports,
      entryPriceMicroUsd: PRICE,
      usdcBalanceMicroUsd: -quote.feeMicroUsd,
    },
    PRICE,
    0n,
    market,
  );

  const latch = await buildLatchInstructions(ctx, authority, quote);
  const close = await buildCloseInstructions(ctx, { authority, shortBaseLots: quote.baseLots, quote: unlatch });

  const { value: blockhash } = await createSolanaRpc(rpcUrl).getLatestBlockhash().send();
  const measure = (label: string, ixs: Instruction[]) => {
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
  };
  measure("latch", latch);
  measure("close", close);
  const plan = planWithdraw(unlatch, quote.depositLamports, PRICE, market, 1_000n);
  console.log(`withdraw now ${plan.withdrawNowLamports} lamports, reserve ${plan.reserveLamports}`);
  measure("unlatch (close + withdraw)", await buildUnlatchInstructions(ctx, authority, quote.baseLots, unlatch, plan));
  ctx.phoenix.dispose();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
