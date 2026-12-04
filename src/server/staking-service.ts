import { address, createSolanaRpc, getBase64Encoder } from "@solana/kit";
import { formatDecimal } from "@/lib/latch/units";
import { assertNoOtherUserTokenAccounts, SettlementRejected, SIGNATURE_FEE_LAMPORTS, TOKEN_ACCOUNT_RENT_LAMPORTS } from "@/lib/phoenix/settlement";
import { fetchJitoYearlyRate, fetchStakeSwap, JupiterUnavailable } from "@/lib/staking/jupiter";
import { decodePoolRate, jitoToLamports, JITO_STAKE_POOL, minAcceptableOut, type PoolRate } from "@/lib/staking/pool";
import {
  assertStakeSimulation,
  compileStake,
  MAX_PRIORITY_FEE_LAMPORTS,
  planStakeSwap,
  StakeRejected,
  stakeAccounts,
  StakeTooLarge,
  type StakeDirection,
} from "@/lib/staking/swap";
import { serverConfig } from "./env";
import { UserError } from "./http";

// SOL left in the wallet after staking: enough for the fees and account rent of unstaking and latching.
export const STAKE_RESERVE_LAMPORTS = 10_000_000n;
export const MIN_STAKE_LAMPORTS = 10_000_000n;
// Unstaking less than this is worth less than its fees.
export const MIN_UNSTAKE_LAMPORTS = 1_000_000n;
const RATE_TTL_MS = 60 * 60_000;

let cachedRate: { value: number | null; at: number } | null = null;

async function yearlyRate(): Promise<number | null> {
  if (cachedRate && Date.now() - cachedRate.at < RATE_TTL_MS) return cachedRate.value;
  const value = await fetchJitoYearlyRate();
  // A failed read is cached briefly too, so a Jito outage does not slow every page load.
  cachedRate = { value, at: value === null ? Date.now() - RATE_TTL_MS + 5 * 60_000 : Date.now() };
  return value;
}

type Rpc = ReturnType<typeof createSolanaRpc>;

function sol(lamports: bigint): string {
  return formatDecimal(lamports, 9);
}

function readTokenAmount(data: unknown): bigint {
  const encoded = Array.isArray(data) ? String(data[0]) : "";
  const bytes = Uint8Array.from(getBase64Encoder().encode(encoded));
  if (bytes.length < 72) return 0n;
  return new DataView(bytes.buffer).getBigUint64(64, true);
}

async function readStakeState(rpc: Rpc, authority: string) {
  const accounts = await stakeAccounts(authority);
  const { value } = await rpc
    .getMultipleAccounts([address(authority), address(accounts.jitoAccount), address(accounts.wrappedSolAccount), address(JITO_STAKE_POOL)], {
      encoding: "base64",
      commitment: "confirmed",
    })
    .send();
  const [wallet, jito, wrapped, pool] = value;
  if (!pool) throw new Error("Jito's stake pool could not be read");
  const rate: PoolRate = decodePoolRate(String(pool.owner), String((pool.data as unknown[])[0]));
  return {
    accounts,
    rate,
    walletLamports: wallet ? BigInt(wallet.lamports) : 0n,
    jitoAtoms: jito ? readTokenAmount(jito.data) : 0n,
    hasWrappedSolAccount: Boolean(wrapped),
  };
}

export function stakeableLamports(walletLamports: bigint): bigint {
  return walletLamports > STAKE_RESERVE_LAMPORTS ? walletLamports - STAKE_RESERVE_LAMPORTS : 0n;
}

export async function stakingSummary(authority: string) {
  const rpc = createSolanaRpc(serverConfig().rpcUrl);
  const [state, rate] = await Promise.all([readStakeState(rpc, authority), yearlyRate()]);
  return {
    walletLamports: state.walletLamports,
    stakeableLamports: stakeableLamports(state.walletLamports),
    reserveLamports: STAKE_RESERVE_LAMPORTS,
    minStakeLamports: MIN_STAKE_LAMPORTS,
    jitoAtoms: state.jitoAtoms,
    jitoValueLamports: jitoToLamports(state.jitoAtoms, state.rate),
    pool: state.rate,
    yearlyRate: rate,
  };
}

// Checks that the wallet can afford what it asked for, in words for the user.
export function checkStakeAmount(
  direction: StakeDirection,
  amount: bigint,
  state: { walletLamports: bigint; jitoAtoms: bigint; rate: PoolRate; hasWrappedSolAccount: boolean },
): void {
  if (direction === "stake") {
    const max = stakeableLamports(state.walletLamports);
    if (amount < MIN_STAKE_LAMPORTS) throw new UserError(`Stake at least ${sol(MIN_STAKE_LAMPORTS)} SOL.`, 422);
    if (amount > max) {
      throw new UserError(
        max > 0n
          ? `You can stake at most ${sol(max)} SOL. Latch keeps ${sol(STAKE_RESERVE_LAMPORTS)} SOL in your wallet for fees.`
          : `Latch keeps ${sol(STAKE_RESERVE_LAMPORTS)} SOL in your wallet for fees, so there is nothing to stake yet.`,
        422,
      );
    }
    return;
  }
  if (amount > state.jitoAtoms) throw new UserError("That is more than you have staked.", 422);
  if (jitoToLamports(amount, state.rate) < MIN_UNSTAKE_LAMPORTS) {
    throw new UserError(`Unstake at least ${sol(MIN_UNSTAKE_LAMPORTS)} SOL worth.`, 422);
  }
  // The fee, the priority fee and, while the swap runs, a wrapped SOL account are paid up front.
  const upfront = SIGNATURE_FEE_LAMPORTS + MAX_PRIORITY_FEE_LAMPORTS + (state.hasWrappedSolAccount ? 0n : TOKEN_ACCOUNT_RENT_LAMPORTS);
  if (state.walletLamports < upfront) {
    throw new UserError(`Add at least ${sol(upfront - state.walletLamports)} SOL to your wallet to cover the network fee, then try again.`, 422);
  }
}

// An unsigned swap for the user's wallet: SOL into JitoSOL ("stake") or back ("unstake"). `amount` is
// lamports to stake, or JitoSOL atoms to unstake. Checked and simulated before it is returned.
export async function stakeTransaction(direction: StakeDirection, authority: string, amount: bigint) {
  const config = serverConfig();
  const rpc = createSolanaRpc(config.rpcUrl);
  const state = await readStakeState(rpc, authority);
  checkStakeAmount(direction, amount, state);
  const minOut = minAcceptableOut(direction, amount, state.rate, config.slippageBps);
  try {
    const { instructions } = await fetchStakeSwap(direction, authority, amount, config.slippageBps);
    let plan;
    try {
      plan = planStakeSwap(instructions, { ...state.accounts, direction, amountIn: amount, minOut, maxSlippageBps: config.slippageBps });
    } catch (error) {
      throw new StakeRejected(error instanceof Error ? error.message : String(error), { cause: error });
    }
    await assertNoOtherUserTokenAccounts(rpc, address(authority), plan.writableAccounts);
    const built = await compileStake(rpc, plan);
    await assertStakeSimulation(rpc, built.transaction, plan);
    return {
      direction,
      ...built,
      amountIn: amount,
      // The least that comes back, guaranteed by the swap itself, and its worth in SOL.
      minOut: plan.guaranteedOut,
      minOutLamports: direction === "stake" ? jitoToLamports(plan.guaranteedOut, state.rate) : plan.guaranteedOut,
      feeLamports: SIGNATURE_FEE_LAMPORTS + plan.priorityFeeLamports,
    };
  } catch (error) {
    if (error instanceof JupiterUnavailable) {
      console.error(error);
      throw new UserError("Jupiter is not answering right now. Nothing was sent. Please try again in a minute.", 503);
    }
    if (error instanceof StakeRejected || error instanceof StakeTooLarge || error instanceof SettlementRejected) {
      console.error("stake swap refused", error.message);
      throw new UserError("Latch could not prepare a safe swap right now. Nothing was sent. Please try again in a minute.", 503);
    }
    throw error;
  }
}
