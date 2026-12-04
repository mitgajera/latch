import { getAddressDecoder, getBase64Encoder } from "@solana/kit";
import { BPS } from "@/lib/latch/units";

// Jito's stake pool, read straight from the chain. Its rate (SOL held per JitoSOL) is the independent
// yardstick every swap is held to: Jupiter's quote and instruction must give back close to what the pool
// itself says the tokens are worth.

export const JITOSOL_MINT = "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn";
export const JITO_STAKE_POOL = "Jito4APyf642JPZPx3hGc6WWJ8zPKtRbRs4P815Awbb";
export const STAKE_POOL_PROGRAM = "SPoo1Ku8WFXoNDMHPsrGSTSG1Y47rzgn41SLUNakuHy";
// What a swap may give back below the pool's own rate, before the slippage the user accepts: the market
// for JitoSOL sits within a few hundredths of a percent of it on a normal day.
export const MAX_POOL_GAP_BPS = 100n;

// SPL stake pool layout: account type (1), manager, staker, deposit authority (32 each), withdraw bump
// (1), validator list, reserve stake (32 each), pool mint at 162, fee account, token program (32 each),
// then total lamports at 258 and pool token supply at 266.
const ACCOUNT_TYPE_STAKE_POOL = 1;
const POOL_MINT = 162;
const TOTAL_LAMPORTS = 258;
const POOL_TOKEN_SUPPLY = 266;
const MIN_BYTES = 274;

export interface PoolRate {
  totalLamports: bigint;
  poolTokenSupply: bigint;
}

export function decodePoolRate(owner: string, base64: string): PoolRate {
  if (owner !== STAKE_POOL_PROGRAM) throw new Error("stake pool account has an unexpected owner");
  const data = Uint8Array.from(getBase64Encoder().encode(base64));
  if (data.length < MIN_BYTES || data[0] !== ACCOUNT_TYPE_STAKE_POOL) throw new Error("stake pool account is not readable");
  const mint = getAddressDecoder().decode(data.subarray(POOL_MINT, POOL_MINT + 32));
  if (mint !== JITOSOL_MINT) throw new Error("stake pool is not Jito's");
  const view = new DataView(data.buffer, data.byteOffset);
  const totalLamports = view.getBigUint64(TOTAL_LAMPORTS, true);
  const poolTokenSupply = view.getBigUint64(POOL_TOKEN_SUPPLY, true);
  // A JitoSOL has never been worth less than a SOL, and a pool with nothing in it has no rate.
  if (poolTokenSupply === 0n || totalLamports < poolTokenSupply) throw new Error("stake pool rate is not usable");
  return { totalLamports, poolTokenSupply };
}

// JitoSOL atoms are worth this many lamports at the pool's rate, rounded down.
export function jitoToLamports(atoms: bigint, rate: PoolRate): bigint {
  return (atoms * rate.totalLamports) / rate.poolTokenSupply;
}

// Lamports buy this many JitoSOL atoms at the pool's rate, rounded down.
export function lamportsToJito(lamports: bigint, rate: PoolRate): bigint {
  return (lamports * rate.poolTokenSupply) / rate.totalLamports;
}

// The least a swap of `amountIn` may promise to give back: the pool's own value less the market gap and
// the slippage the user accepts.
export function minAcceptableOut(direction: "stake" | "unstake", amountIn: bigint, rate: PoolRate, slippageBps: bigint): bigint {
  const fair = direction === "stake" ? lamportsToJito(amountIn, rate) : jitoToLamports(amountIn, rate);
  const keep = BPS - MAX_POOL_GAP_BPS - slippageBps;
  if (keep <= 0n) throw new RangeError("slippage too large");
  return (fair * keep) / BPS;
}
