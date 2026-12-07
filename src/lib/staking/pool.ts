import { getAddressDecoder, getBase64Encoder } from "@solana/kit";
import { BPS } from "@/lib/latch/units";
import { INFINITY_PROGRAM, MARINADE_PROGRAM, type StakeToken } from "./tokens";

// Each staked token's rate (SOL per token), read straight from its own program's account on chain. It is
// the independent yardstick every swap is held to: Jupiter's quote and instruction must give back close
// to what the token's own program says it is worth.

// What a swap may give back below that rate, before the slippage the user accepts: the market for these
// tokens sits within a few tenths of a percent of it on a normal day.
export const MAX_POOL_GAP_BPS = 100n;

// Lamports per token is totalLamports / poolTokenSupply.
export interface PoolRate {
  totalLamports: bigint;
  poolTokenSupply: bigint;
}

export interface RawAccount {
  owner: string;
  // Base64 account data.
  data: string;
}

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

// SPL stake pool layout: account type (1), manager, staker, deposit authority (32 each), withdraw bump
// (1), validator list, reserve stake (32 each), pool mint at 162, fee account, token program (32 each),
// then total lamports at 258 and pool token supply at 266. Sanctum's pools use the same layout.
const SPL_ACCOUNT_TYPE_STAKE_POOL = 1;
const SPL_POOL_MINT = 162;
const SPL_TOKEN_PROGRAM = 226;
const SPL_TOTAL_LAMPORTS = 258;
const SPL_POOL_TOKEN_SUPPLY = 266;
const SPL_MIN_BYTES = 274;

// Marinade's state: Anchor discriminator, mSOL mint at 8, and the mSOL price (SOL per mSOL, 32.32 fixed
// point) at 512.
const MARINADE_DISCRIMINATOR = [0xd8, 0x92, 0x6b, 0x5e, 0x68, 0x4b, 0xb6, 0xb1];
const MARINADE_MINT = 8;
const MARINADE_PRICE = 512;
const MARINADE_PRICE_DENOMINATOR = 1n << 32n;

// Infinity's pool state: total SOL value at 0, the protocol fee at 8, version at 12, disabled at 13,
// rebalancing at 14, then four authorities and the INF mint at 144.
const INFINITY_VERSION = 12;
const INFINITY_DISABLED = 13;
const INFINITY_REBALANCING = 14;
const INFINITY_MINT = 144;
const INFINITY_MIN_BYTES = 176;
// SPL token mint layout: supply at 36, 82 bytes in all.
const MINT_SUPPLY = 36;
const MINT_BYTES = 82;

function bytesOf(account: RawAccount): Uint8Array {
  return Uint8Array.from(getBase64Encoder().encode(account.data));
}

function mintAt(data: Uint8Array, offset: number): string {
  return getAddressDecoder().decode(data.subarray(offset, offset + 32));
}

function u64At(data: Uint8Array, offset: number): bigint {
  return new DataView(data.buffer, data.byteOffset).getBigUint64(offset, true);
}

// A staked SOL token has never been worth less than a SOL, and an empty pool has no rate.
function usable(rate: PoolRate): PoolRate {
  if (rate.poolTokenSupply === 0n || rate.totalLamports < rate.poolTokenSupply) throw new Error("stake pool rate is not usable");
  return rate;
}

function splRate(token: StakeToken, program: string, pool: RawAccount): PoolRate {
  if (pool.owner !== program) throw new Error("stake pool account has an unexpected owner");
  const data = bytesOf(pool);
  if (data.length < SPL_MIN_BYTES || data[0] !== SPL_ACCOUNT_TYPE_STAKE_POOL) throw new Error("stake pool account is not readable");
  if (mintAt(data, SPL_POOL_MINT) !== token.mint) throw new Error(`stake pool is not ${token.symbol}'s`);
  // The swap checks assume the classic token program, so a pool on another one is refused.
  if (mintAt(data, SPL_TOKEN_PROGRAM) !== TOKEN_PROGRAM) throw new Error("stake pool uses another token program");
  return usable({ totalLamports: u64At(data, SPL_TOTAL_LAMPORTS), poolTokenSupply: u64At(data, SPL_POOL_TOKEN_SUPPLY) });
}

function marinadeRate(token: StakeToken, state: RawAccount): PoolRate {
  if (state.owner !== MARINADE_PROGRAM) throw new Error("Marinade state has an unexpected owner");
  const data = bytesOf(state);
  if (data.length < MARINADE_PRICE + 8 || !MARINADE_DISCRIMINATOR.every((byte, i) => data[i] === byte)) {
    throw new Error("Marinade state is not readable");
  }
  if (mintAt(data, MARINADE_MINT) !== token.mint) throw new Error("Marinade state is not mSOL's");
  return usable({ totalLamports: u64At(data, MARINADE_PRICE), poolTokenSupply: MARINADE_PRICE_DENOMINATOR });
}

function infinityRate(token: StakeToken, pool: RawAccount, mint: RawAccount): PoolRate {
  if (pool.owner !== INFINITY_PROGRAM) throw new Error("Infinity pool has an unexpected owner");
  const data = bytesOf(pool);
  if (data.length < INFINITY_MIN_BYTES || data[INFINITY_VERSION] === 0) throw new Error("Infinity pool is not readable");
  if (mintAt(data, INFINITY_MINT) !== token.mint) throw new Error("Infinity pool is not INF's");
  // While disabled or mid rebalance, the pool's SOL value is not a fair price.
  if (data[INFINITY_DISABLED] !== 0 || data[INFINITY_REBALANCING] !== 0) throw new Error("Infinity pool is not taking swaps");
  if (mint.owner !== TOKEN_PROGRAM) throw new Error("INF mint has an unexpected owner");
  const mintData = bytesOf(mint);
  if (mintData.length !== MINT_BYTES) throw new Error("INF mint is not readable");
  return usable({ totalLamports: u64At(data, 0), poolTokenSupply: u64At(mintData, MINT_SUPPLY) });
}

// `accounts` are the ones rateAccounts(token) names, in that order. Throws when any is missing, is not
// the account it should be, or gives no usable rate.
export function decodeRate(token: StakeToken, accounts: readonly (RawAccount | null | undefined)[]): PoolRate {
  const [first, second] = accounts;
  if (!first) throw new Error(`${token.symbol}'s rate account could not be read`);
  if (token.source.kind === "spl") return splRate(token, token.source.program, first);
  if (token.source.kind === "marinade") return marinadeRate(token, first);
  if (!second) throw new Error("INF mint could not be read");
  return infinityRate(token, first, second);
}

// Token atoms are worth this many lamports at the rate, rounded down. Every token here has 9 decimals.
export function tokensToLamports(atoms: bigint, rate: PoolRate): bigint {
  return (atoms * rate.totalLamports) / rate.poolTokenSupply;
}

// Lamports buy this many token atoms at the rate, rounded down.
export function lamportsToTokens(lamports: bigint, rate: PoolRate): bigint {
  return (lamports * rate.poolTokenSupply) / rate.totalLamports;
}

// The least a swap of `amountIn` may promise to give back: the token's own value less the market gap
// and the slippage the user accepts.
export function minAcceptableOut(direction: "stake" | "unstake", amountIn: bigint, rate: PoolRate, slippageBps: bigint): bigint {
  const fair = direction === "stake" ? lamportsToTokens(amountIn, rate) : tokensToLamports(amountIn, rate);
  const keep = BPS - MAX_POOL_GAP_BPS - slippageBps;
  if (keep <= 0n) throw new RangeError("slippage too large");
  return (fair * keep) / BPS;
}
