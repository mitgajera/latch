// Reads a transaction that touched one of the user's staked SOL token accounts and says whether it
// staked or unstaked, from the change in that token's balance for the user.

export interface StakeActivityEntry {
  signature: string;
  kind: "staked" | "unstaked";
  // Seconds since the epoch, or null when the cluster did not record a block time.
  time: number | null;
  symbol: string;
  // The token amount that came in or went out, in base units, with the token's decimals.
  tokenAmount: bigint;
  decimals: number;
  ok: boolean;
}

interface TokenBalance {
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string; decimals: number };
}

export interface RawStakeTransaction {
  blockTime: bigint | number | null;
  transaction: { signatures: readonly string[] };
  meta: {
    err: unknown;
    preTokenBalances?: readonly TokenBalance[] | null;
    postTokenBalances?: readonly TokenBalance[] | null;
  } | null;
}

function balanceOf(list: readonly TokenBalance[] | null | undefined, owner: string, mint: string): { amount: bigint; decimals: number } | null {
  const match = list?.find((balance) => balance.owner === owner && balance.mint === mint);
  if (!match || !/^\d+$/.test(match.uiTokenAmount.amount)) return null;
  return { amount: BigInt(match.uiTokenAmount.amount), decimals: match.uiTokenAmount.decimals };
}

// Null when the transaction failed or did not change the user's balance of this token.
export function classifyStakeTransaction(raw: RawStakeTransaction, owner: string, mint: string, symbol: string): StakeActivityEntry | null {
  if (!raw.meta || (raw.meta.err !== null && raw.meta.err !== undefined)) return null;
  const before = balanceOf(raw.meta.preTokenBalances, owner, mint);
  const after = balanceOf(raw.meta.postTokenBalances, owner, mint);
  const decimals = after?.decimals ?? before?.decimals;
  if (decimals === undefined) return null;
  const change = (after?.amount ?? 0n) - (before?.amount ?? 0n);
  if (change === 0n) return null;
  return {
    signature: raw.transaction.signatures[0] ?? "",
    kind: change > 0n ? "staked" : "unstaked",
    time: raw.blockTime === null ? null : Number(raw.blockTime),
    symbol,
    tokenAmount: change > 0n ? change : -change,
    decimals,
    ok: true,
  };
}
