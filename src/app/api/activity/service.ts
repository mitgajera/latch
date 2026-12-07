import {
  getPhoenixTraderSubaccountAddress,
  resolvePhoenixBuilderAddresses,
  type Authority,
} from "@ellipsis-labs/rise";
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { address, createSolanaRpc, type Signature } from "@solana/kit";
import { classifyTransaction, type ActivityEntry, type RawTransaction } from "@/lib/phoenix/activity";
import { classifyStakeTransaction, type RawStakeTransaction, type StakeActivityEntry } from "@/lib/staking/activity";
import { STAKE_TOKENS } from "@/lib/staking/tokens";
import { serverConfig } from "@/server/env";
import { RateLimiter } from "@/server/rate-limit";

export const PAGE_SIZE = 25;
// Recent stakes and unstakes per token, shown with the newest page.
const STAKE_ACTIVITY_PER_TOKEN = 5;
const CACHE_TTL_MS = 30_000;
// The newest page is what a user checks right after a latch, so it goes stale sooner.
const NEWEST_PAGE_TTL_MS = 10_000;
const CACHE_MAX_KEYS = 500;
// Fetching a page costs one RPC call per transaction, so fetch a few at a time and back off when
// the RPC provider says to slow down.
const FETCH_CONCURRENCY = 3;
const RETRIES = 3;
const RETRY_BASE_MS = 400;

// Each uncached page costs about 26 RPC calls, so this matches the onboard routes' per-IP budget.
export const activityByIp = new RateLimiter(20, 60_000);

export interface ActivityPage {
  entries: (ActivityEntry | StakeActivityEntry)[];
  // Pass as `before` to read older entries, or null when there are none.
  nextBefore: string | null;
}

// Holds the pending load too, so simultaneous requests for one page share a single set of RPC calls.
const cache = new Map<string, { page: Promise<ActivityPage>; at: number }>();

function isRateLimited(error: unknown): boolean {
  const context = (error as { context?: { statusCode?: unknown } } | null)?.context;
  return context?.statusCode === 429;
}

export async function withRetry<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= RETRIES || !isRateLimited(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_BASE_MS * 2 ** attempt));
    }
  }
}

export async function mapLimited<T, R>(items: readonly T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  });
  await Promise.all(runners);
  return results;
}

async function loadPage(authority: Authority, before: Signature | null): Promise<ActivityPage> {
  const rpc = createSolanaRpc(serverConfig().rpcUrl);
  const { phoenixProgramAddress } = resolvePhoenixBuilderAddresses();
  const trader = await getPhoenixTraderSubaccountAddress({
    authority,
    traderPdaIndex: 0,
    subaccountIndex: 0,
    phoenixProgramAddress,
  });

  const signatures = await withRetry(() =>
    // Same commitment as the transaction reads, so a new latch shows before it is finalized.
    rpc
      .getSignaturesForAddress(trader, {
        limit: PAGE_SIZE,
        commitment: "confirmed",
        ...(before ? { before } : {}),
      })
      .send(),
  );

  const entries = await mapLimited(signatures, FETCH_CONCURRENCY, async (info): Promise<ActivityEntry> => {
    let raw = null;
    try {
      raw = await withRetry(() =>
        rpc
          .getTransaction(info.signature, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "confirmed" })
          .send(),
      );
    } catch (error) {
      // One unreadable transaction should not hide the rest of the page.
      console.error(error);
    }
    if (raw) return classifyTransaction(raw as unknown as RawTransaction, phoenixProgramAddress, trader, authority);
    // Listed but not readable right now: show it plainly rather than drop it.
    return {
      signature: info.signature,
      kind: "other",
      time: info.blockTime === null ? null : Number(info.blockTime),
      lamports: 0n,
      ok: info.err === null,
      byAutopilot: false,
    };
  });

  // Staking happens in the wallet, not the Phoenix account, so it is read from the user's staked SOL token
  // accounts and shown with the newest page only.
  const staking = before ? [] : await stakeActivity(rpc, authority);
  const all: (ActivityEntry | StakeActivityEntry)[] = [...entries, ...staking];
  // Newest first; an entry with no block time yet is the newest there is.
  all.sort((a, b) => (b.time ?? Number.MAX_SAFE_INTEGER) - (a.time ?? Number.MAX_SAFE_INTEGER));

  return {
    entries: all,
    nextBefore: signatures.length === PAGE_SIZE ? signatures[signatures.length - 1].signature : null,
  };
}

async function stakeActivity(rpc: ReturnType<typeof createSolanaRpc>, authority: Authority): Promise<StakeActivityEntry[]> {
  const perToken = await mapLimited(STAKE_TOKENS, FETCH_CONCURRENCY, async (token) => {
    try {
      const [account] = await findAssociatedTokenPda({ owner: address(authority), mint: address(token.mint), tokenProgram: TOKEN_PROGRAM_ADDRESS });
      const signatures = await withRetry(() =>
        rpc.getSignaturesForAddress(account, { limit: STAKE_ACTIVITY_PER_TOKEN, commitment: "confirmed" }).send(),
      );
      const rows = await mapLimited(signatures, FETCH_CONCURRENCY, async (info) => {
        const raw = await withRetry(() =>
          rpc.getTransaction(info.signature, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "confirmed" }).send(),
        );
        return raw ? classifyStakeTransaction(raw as unknown as RawStakeTransaction, authority, token.mint, token.symbol) : null;
      });
      return rows.filter((row): row is StakeActivityEntry => row !== null);
    } catch (error) {
      // Staking rows are extra: a failed read leaves the Phoenix activity as it is.
      console.error(error);
      return [];
    }
  });
  return perToken.flat();
}

// Read only: it lists and reads transactions, and never signs or sends one.
export function activityPage(authority: Authority, before: Signature | null): Promise<ActivityPage> {
  const key = `${authority}:${before ?? ""}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < (before ? CACHE_TTL_MS : NEWEST_PAGE_TTL_MS)) return hit.page;

  const page = loadPage(authority, before);
  cache.delete(key);
  cache.set(key, { page, at: Date.now() });
  if (cache.size > CACHE_MAX_KEYS) cache.delete(cache.keys().next().value as string);
  // A failed load is not kept, so the next request tries again.
  page.catch(() => {
    if (cache.get(key)?.page === page) cache.delete(key);
  });
  return page;
}
