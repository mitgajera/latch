// The staked SOL tokens Latch can swap into and back. Each one's own program account on chain gives the
// SOL a token is worth, and that rate is the yardstick every swap is held to (see pool.ts). Every address
// here was checked against mainnet: the rate account is owned by the program named, and names the mint.

export type StakeTokenId = "jitosol" | "hsol" | "msol" | "jupsol" | "inf" | "bsol";

export type RateSource =
  // An SPL stake pool (or Sanctum's copy of the program): total lamports over pool token supply.
  | { kind: "spl"; pool: string; program: string }
  // Marinade's state account, whose mSOL price is SOL per mSOL in 32.32 fixed point.
  | { kind: "marinade"; state: string }
  // Sanctum Infinity's pool state: the SOL value of the whole basket over the INF supply.
  | { kind: "infinity"; pool: string };

export interface StakeToken {
  id: StakeTokenId;
  symbol: string;
  mint: string;
  source: RateSource;
  // Who runs it, in a few words for the picker.
  detail: string;
  // DefiLlama's yield pool for the token's staking rate.
  yieldPool: string;
}

export const SPL_STAKE_POOL_PROGRAM = "SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy";
export const SANCTUM_SINGLE_POOL_PROGRAM = "SP12tWFxD9oJsVWNavTTBZvMbA6gkAmxtVgxdqvyvhY";
export const SANCTUM_MULTI_POOL_PROGRAM = "SPMBzsVUuoHA4Jm6KunbsotaahvVikZs1JyTW6iJvbn";
export const MARINADE_PROGRAM = "MarBmsSgKXdrN1egZf5sqe1TMai9K1rChYNDJgjq7aD";
export const INFINITY_PROGRAM = "5ocnV1qiCgaQR8Jb8xWnVbApfaygJ8tNoZfgPwsgx9kx";

export const STAKE_TOKENS: readonly StakeToken[] = [
  {
    id: "jitosol",
    symbol: "JitoSOL",
    mint: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn",
    source: { kind: "spl", pool: "Jito4APyf642JPZPx3hGc6WWJ8zPKtRbRs4P815Awbb", program: SPL_STAKE_POOL_PROGRAM },
    detail: "Jito, adds block tips",
    yieldPool: "0e7d0722-9054-4907-8593-567b353c0900",
  },
  {
    id: "hsol",
    symbol: "hSOL",
    mint: "he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A",
    source: { kind: "spl", pool: "3wK2g8ZdzAH8FJ7PKr2RcvGh7V9VYson5hrVsJM5Lmws", program: SANCTUM_SINGLE_POOL_PROGRAM },
    detail: "Helius validator",
    yieldPool: "d7e101d6-8e6c-4348-9c5f-62398872a301",
  },
  {
    id: "msol",
    symbol: "mSOL",
    mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So",
    source: { kind: "marinade", state: "8szGkuLTAux9XMgZ2vtY39jVSowEcpBfFfD8hXSEqdGC" },
    detail: "Marinade, spread wide",
    yieldPool: "b3f93865-5ec8-4662-90a0-11808e0aa2bd",
  },
  {
    id: "jupsol",
    symbol: "JupSOL",
    mint: "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v",
    source: { kind: "spl", pool: "8VpRhuxa7sUUepdY3kQiTmX9rS5vx4WgaXiAnXq4KCtr", program: SANCTUM_MULTI_POOL_PROGRAM },
    detail: "Jupiter validator",
    yieldPool: "52bd72a7-9e81-4112-abb4-71673e8de9bf",
  },
  {
    id: "inf",
    symbol: "INF",
    mint: "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm",
    source: { kind: "infinity", pool: "AYhux5gJzCoeoc1PoJ1VxwPDe22RwcvpHviLDD1oCGvW" },
    detail: "Sanctum, a basket",
    yieldPool: "3075a746-bdd1-4aac-bcd5-b035abee2622",
  },
  {
    id: "bsol",
    symbol: "bSOL",
    mint: "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1",
    source: { kind: "spl", pool: "stk9ApL5HeVAwPLr3TLhDXdZS8ptVu7zp6ov8HFDuMi", program: SPL_STAKE_POOL_PROGRAM },
    detail: "BlazeStake, smaller validators",
    yieldPool: "387d6732-59f0-4ae0-8a88-aba75a5cbe4a",
  },
];

export function isStakeTokenId(value: unknown): value is StakeTokenId {
  return typeof value === "string" && STAKE_TOKENS.some((token) => token.id === value);
}

export function stakeToken(id: StakeTokenId): StakeToken {
  const token = STAKE_TOKENS.find((candidate) => candidate.id === id);
  if (!token) throw new Error(`unknown staked token ${id}`);
  return token;
}

// The accounts read to know a token's rate, in the order decodeRate takes them.
export function rateAccounts(token: StakeToken): string[] {
  if (token.source.kind === "spl") return [token.source.pool];
  if (token.source.kind === "marinade") return [token.source.state];
  return [token.source.pool, token.mint];
}
