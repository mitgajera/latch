import { address, createSolanaRpc, getBase64Encoder } from "@solana/kit";
import { formatDecimal } from "@/lib/latch/units";
import { assertNoOtherUserTokenAccounts, SettlementRejected, SIGNATURE_FEE_LAMPORTS, TOKEN_ACCOUNT_RENT_LAMPORTS } from "@/lib/phoenix/settlement";
import { fetchStakeSwap, fetchYearlyRate, JupiterUnavailable } from "@/lib/staking/jupiter";
import { decodeRate, MAX_POOL_GAP_BPS, minAcceptableOut, tokensToLamports, type PoolRate, type RawAccount } from "@/lib/staking/pool";
import {
  assertStakeSimulation,
  compileStake,
  MAX_PRIORITY_FEE_LAMPORTS,
  planStakeSwap,
  StakeRejected,
  stakeAccounts,
  StakeTooLarge,
  type StakeAccounts,
  type StakeDirection,
} from "@/lib/staking/swap";
import { rateAccounts, STAKE_TOKENS, stakeToken, type StakeToken, type StakeTokenId } from "@/lib/staking/tokens";
import { serverConfig } from "./env";
import { UserError } from "./http";

// SOL left in the wallet after staking: enough for the fees and account rent of unstaking and latching.
export const STAKE_RESERVE_LAMPORTS = 10_000_000n;
export const MIN_STAKE_LAMPORTS = 10_000_000n;
// Unstaking less than this is worth less than its fees.
export const MIN_UNSTAKE_LAMPORTS = 1_000_000n;
const RATE_TTL_MS = 60 * 60_000;

const cachedRates = new Map<StakeTokenId, { value: number | null; at: number }>();
const pendingRates = new Map<StakeTokenId, Promise<number | null>>();

// One read per token at a time: requests that arrive while it runs share it.
async function yearlyRate(token: StakeToken): Promise<number | null> {
  const cached = cachedRates.get(token.id);
  if (cached && Date.now() - cached.at < RATE_TTL_MS) return cached.value;
  const pending = pendingRates.get(token.id);
  if (pending) return pending;
  const read = fetchYearlyRate(token)
    .then((value) => {
      // A failed read is cached briefly too, so an outage does not slow every page load.
      cachedRates.set(token.id, { value, at: value === null ? Date.now() - RATE_TTL_MS + 5 * 60_000 : Date.now() });
      return value;
    })
    .finally(() => pendingRates.delete(token.id));
  pendingRates.set(token.id, read);
  return read;
}

type Rpc = ReturnType<typeof createSolanaRpc>;
type ChainAccount = { owner: unknown; data: unknown } | null;

function sol(lamports: bigint): string {
  return formatDecimal(lamports, 9);
}

function readTokenAmount(data: unknown): bigint {
  const encoded = Array.isArray(data) ? String(data[0]) : "";
  const bytes = Uint8Array.from(getBase64Encoder().encode(encoded));
  if (bytes.length < 72) return 0n;
  return new DataView(bytes.buffer).getBigUint64(64, true);
}

function raw(account: ChainAccount): RawAccount | null {
  return account ? { owner: String(account.owner), data: String((account.data as unknown[])[0]) } : null;
}

export interface TokenState {
  token: StakeToken;
  accounts: StakeAccounts;
  atoms: bigint;
  // Null when the token's own rate account could not be read or did not check out.
  rate: PoolRate | null;
}

// The wallet, its wrapped SOL account, and for each token the user's token account and the token's rate
// accounts, in one read.
async function readStakeState(rpc: Rpc, authority: string, tokens: readonly StakeToken[]) {
  const accounts = await Promise.all(tokens.map((token) => stakeAccounts(authority, token.mint)));
  const rateKeys = tokens.map(rateAccounts);
  const keys = [authority, accounts[0].wrappedSolAccount, ...accounts.map((own) => own.tokenAccount), ...rateKeys.flat()];
  const { value } = await rpc
    .getMultipleAccounts(
      keys.map((key) => address(key)),
      { encoding: "base64", commitment: "confirmed" },
    )
    .send();
  const [wallet, wrapped] = value;
  let at = 2 + tokens.length;
  const states: TokenState[] = tokens.map((token, i) => {
    const own = value[2 + i];
    const rateRead = value.slice(at, at + rateKeys[i].length).map((account) => raw(account as ChainAccount));
    at += rateKeys[i].length;
    let rate: PoolRate | null = null;
    try {
      rate = decodeRate(token, rateRead);
    } catch (error) {
      console.error(`${token.symbol} rate not usable`, error instanceof Error ? error.message : error);
    }
    return { token, accounts: accounts[i], atoms: own ? readTokenAmount(own.data) : 0n, rate };
  });
  return {
    walletLamports: wallet ? BigInt(wallet.lamports) : 0n,
    hasWrappedSolAccount: Boolean(wrapped),
    tokens: states,
  };
}

export function stakeableLamports(walletLamports: bigint): bigint {
  return walletLamports > STAKE_RESERVE_LAMPORTS ? walletLamports - STAKE_RESERVE_LAMPORTS : 0n;
}

export async function stakingSummary(authority: string) {
  const rpc = createSolanaRpc(serverConfig().rpcUrl);
  const [state, rates] = await Promise.all([readStakeState(rpc, authority, STAKE_TOKENS), Promise.all(STAKE_TOKENS.map(yearlyRate))]);
  const tokens = state.tokens.map(({ token, atoms, rate }, i) => ({
    id: token.id,
    symbol: token.symbol,
    atoms,
    valueLamports: rate ? tokensToLamports(atoms, rate) : null,
    pool: rate,
    yearlyRate: rates[i],
  }));
  return {
    walletLamports: state.walletLamports,
    stakeableLamports: stakeableLamports(state.walletLamports),
    reserveLamports: STAKE_RESERVE_LAMPORTS,
    minStakeLamports: MIN_STAKE_LAMPORTS,
    // How far below a token's own value a swap may pay: the market gap plus the slippage allowed.
    unstakeAllowanceBps: MAX_POOL_GAP_BPS + serverConfig().slippageBps,
    // What every staked token is worth in SOL, leaving out any whose rate could not be read.
    stakedLamports: tokens.reduce((sum, token) => sum + (token.valueLamports ?? 0n), 0n),
    tokens,
  };
}

// Checks that the wallet can afford what it asked for, in words for the user.
export function checkStakeAmount(
  direction: StakeDirection,
  amount: bigint,
  state: { walletLamports: bigint; atoms: bigint; rate: PoolRate; hasWrappedSolAccount: boolean },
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
  if (amount > state.atoms) throw new UserError("That is more than you have staked.", 422);
  if (tokensToLamports(amount, state.rate) < MIN_UNSTAKE_LAMPORTS) {
    throw new UserError(`Unstake at least ${sol(MIN_UNSTAKE_LAMPORTS)} SOL worth.`, 422);
  }
  // The fee, the priority fee and, while the swap runs, a wrapped SOL account are paid up front.
  const upfront = SIGNATURE_FEE_LAMPORTS + MAX_PRIORITY_FEE_LAMPORTS + (state.hasWrappedSolAccount ? 0n : TOKEN_ACCOUNT_RENT_LAMPORTS);
  if (state.walletLamports < upfront) {
    throw new UserError(`Add at least ${sol(upfront - state.walletLamports)} SOL to your wallet to cover the network fee, then try again.`, 422);
  }
}

// An unsigned swap for the user's wallet: SOL into the staked token ("stake") or back ("unstake").
// `amount` is lamports to stake, or token atoms to unstake. Checked and simulated before it is returned.
export async function stakeTransaction(direction: StakeDirection, tokenId: StakeTokenId, authority: string, amount: bigint) {
  const config = serverConfig();
  const rpc = createSolanaRpc(config.rpcUrl);
  const token = stakeToken(tokenId);
  const read = await readStakeState(rpc, authority, [token]);
  const [{ accounts, atoms, rate }] = read.tokens;
  if (!rate) throw new UserError(`${token.symbol} cannot be priced right now, so nothing was built. Please try again in a minute.`, 503);
  const state = { walletLamports: read.walletLamports, hasWrappedSolAccount: read.hasWrappedSolAccount, atoms, rate };
  checkStakeAmount(direction, amount, state);
  const minOut = minAcceptableOut(direction, amount, rate, config.slippageBps);
  try {
    const { instructions } = await fetchStakeSwap(direction, token.mint, authority, amount, config.slippageBps);
    let plan;
    try {
      plan = planStakeSwap(instructions, { ...accounts, direction, amountIn: amount, minOut, maxSlippageBps: config.slippageBps });
    } catch (error) {
      throw new StakeRejected(error instanceof Error ? error.message : String(error), { cause: error });
    }
    await assertNoOtherUserTokenAccounts(rpc, address(authority), plan.writableAccounts);
    const built = await compileStake(rpc, plan);
    await assertStakeSimulation(rpc, built.transaction, plan);
    return {
      direction,
      token: token.id,
      ...built,
      amountIn: amount,
      // The least that comes back, guaranteed by the swap itself, and its worth in SOL.
      minOut: plan.guaranteedOut,
      minOutLamports: direction === "stake" ? tokensToLamports(plan.guaranteedOut, rate) : plan.guaranteedOut,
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

// Each token's yearly rate, null where it could not be read. Needs no wallet.
export async function stakeYields() {
  return Promise.all(STAKE_TOKENS.map(async (token) => ({ id: token.id, yearlyRate: await yearlyRate(token) })));
}
