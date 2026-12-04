import {
  getPhoenixTraderSubaccountAddress,
  resolvePhoenixBuilderAddresses,
  type Authority,
} from "@ellipsis-labs/rise";
import { createSolanaRpc, isAddress } from "@solana/kit";
import { mapLimited, withRetry } from "@/app/api/activity/service";
import type { RawTransaction } from "@/lib/phoenix/activity";
import { AccountNotFoundError } from "@/lib/phoenix/client";
import { entryPriceMicroUsd } from "@/lib/phoenix/hawkeye";
import { readLiveAccount } from "@/lib/phoenix/unlatch";
import { aggregateProof, toProofEntry, type ProofEntry, type ProofSummary, type WalletSnapshot } from "@/lib/proof/proof";
import { ConfigError } from "./http";
import { marketSummary, phoenixContext } from "./latch-service";
import { RateLimiter } from "./rate-limit";

// Latch adds no marker of its own to the transactions it builds (no memo, and the builder fee is off),
// so the proof follows a configured list of Latch wallets rather than discovering them on chain.
export const DEMO_WALLET = "3WzsSyZ4YaxbbYAZY4serBpuUSjoMp4Hi49cjd5TS3wo";
const MAX_WALLETS = 20;
// Recent transactions read per wallet. Each one is an RPC call, so the page stays cheap.
const SIGNATURES_PER_WALLET = 40;
const FETCH_CONCURRENCY = 3;
const PROOF_TTL_MS = 60_000;

// One uncached load costs about 40 RPC calls per wallet, but the 60 second cache means almost every
// request is free; this only stops one client from hammering the route.
export const proofByIp = new RateLimiter(30, 60_000);

export function proofWallets(raw = process.env.LATCH_PROOF_WALLETS): string[] {
  if (raw === undefined || raw.trim() === "") return [DEMO_WALLET];
  const wallets = [...new Set(raw.split(",").map((part) => part.trim()).filter(Boolean))];
  const bad = wallets.find((wallet) => !isAddress(wallet));
  if (bad !== undefined) throw new ConfigError("LATCH_PROOF_WALLETS holds something that is not a Solana address");
  if (wallets.length > MAX_WALLETS) throw new ConfigError(`LATCH_PROOF_WALLETS lists more than ${MAX_WALLETS} wallets`);
  return wallets;
}

async function readWallet(wallet: string): Promise<WalletSnapshot> {
  const { config, ctx } = phoenixContext();
  const rpc = createSolanaRpc(config.rpcUrl);
  const { phoenixProgramAddress } = resolvePhoenixBuilderAddresses();
  const authority = wallet as Authority;
  const trader = await getPhoenixTraderSubaccountAddress({
    authority,
    traderPdaIndex: 0,
    subaccountIndex: 0,
    phoenixProgramAddress,
  });

  const [account, market, signatures] = await Promise.all([
    readLiveAccount(ctx, authority).catch((error) => {
      if (error instanceof AccountNotFoundError) return null;
      throw error;
    }),
    marketSummary(),
    withRetry(() => rpc.getSignaturesForAddress(trader, { limit: SIGNATURES_PER_WALLET }).send()),
  ]);

  const succeeded = signatures.filter((info) => info.err === null);
  const entries = await mapLimited(succeeded, FETCH_CONCURRENCY, async (info): Promise<ProofEntry | null> => {
    try {
      const raw = await withRetry(() =>
        rpc.getTransaction(info.signature, { encoding: "json", maxSupportedTransactionVersion: 0 }).send(),
      );
      return raw ? toProofEntry(raw as unknown as RawTransaction, wallet, phoenixProgramAddress, trader) : null;
    } catch (error) {
      // One unreadable transaction should not hide the rest.
      console.error(error);
      return null;
    }
  });

  const shortLamports = account && account.position.baseLots < 0n ? -account.position.baseLots * market.minimumLamports : 0n;
  return {
    wallet,
    latched:
      account && shortLamports > 0n
        ? {
            lamports: shortLamports,
            entryPriceMicroUsd: entryPriceMicroUsd(account.position, market.minimumLamports),
            earnedMicroUsd: account.position.unsettledFundingMicroUsd,
          }
        : null,
    entries: entries.filter((entry): entry is ProofEntry => entry !== null),
    complete: signatures.length < SIGNATURES_PER_WALLET,
  };
}

async function loadProof(): Promise<ProofSummary> {
  const wallets = proofWallets();
  // One wallet at a time: each already reads its transactions in parallel.
  const snapshots: WalletSnapshot[] = [];
  for (const wallet of wallets) snapshots.push(await readWallet(wallet));
  return aggregateProof(snapshots);
}

// Holds the pending load too, so simultaneous requests share one set of RPC calls.
let cached: { proof: Promise<ProofSummary>; at: number } | null = null;

// Read only: it lists and reads accounts and transactions, and never signs or sends one.
export function liveProof(): Promise<ProofSummary> {
  if (cached && Date.now() - cached.at < PROOF_TTL_MS) return cached.proof;
  const proof = loadProof();
  const entry = { proof, at: Date.now() };
  cached = entry;
  // A failed load is not kept, so the next request tries again.
  proof.catch(() => {
    if (cached === entry) cached = null;
  });
  return proof;
}
