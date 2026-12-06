import type { Authority } from "@ellipsis-labs/rise";
import { createSolanaRpc } from "@solana/kit";
import { autopilotActive, buildAutopilotRevoke, buildAutopilotSetup, readDelegation } from "@/lib/phoenix/delegation";
import { UserError } from "@/server/http";
import { RateLimiter, enforce } from "@/server/rate-limit";
import { phoenixContext, unsignedTransaction } from "@/server/latch-service";
import { keeperConfigured, keeperSigner } from "./keeper";
import { requireOwner } from "./privy-auth";

// Autopilot for any wallet: the owner keeps SOL in their own Phoenix account and appoints Latch's
// automation key to latch and unlatch it. These build the transactions the owner signs in their own
// wallet; Latch never signs them.

const buildByWallet = new RateLimiter(20, 3_600_000);
// Turning autopilot off is owner-signed and harmless, so it never waits behind setup attempts.
const revokeByWallet = new RateLimiter(60, 3_600_000);
// Network fees and rent stay in the wallet.
const WALLET_RESERVE_LAMPORTS = 5_000_000n;

function needKeeper() {
  if (!keeperConfigured()) throw new UserError("Autopilot is not available right now.", 503);
}

export async function autopilotStatus(request: Request, authority: Authority) {
  await requireOwner(request, authority);
  needKeeper();
  const keeper = await keeperSigner();
  const { ctx } = phoenixContext();
  const delegation = await readDelegation(ctx, authority);
  return {
    keeper: keeper.address,
    phoenixReady: delegation !== null,
    active: autopilotActive(delegation, keeper.address),
    readyLamports: delegation?.nativeSolLamports ?? 0n,
  };
}

export async function autopilotSetupTransaction(request: Request, authority: Authority, depositLamports: bigint) {
  await requireOwner(request, authority);
  needKeeper();
  enforce(buildByWallet, `wallet:${authority}`);
  const keeper = await keeperSigner();
  const { config, ctx } = phoenixContext();
  const delegation = await readDelegation(ctx, authority);
  if (!delegation) throw new UserError("Set up Latch first, then turn on autopilot.", 409);
  const balance = (await createSolanaRpc(config.rpcUrl).getBalance(authority).send()).value;
  if (depositLamports > 0n && balance < depositLamports + WALLET_RESERVE_LAMPORTS) {
    throw new UserError("Keep about 0.005 SOL in your wallet for network fees.", 422);
  }
  const instructions = await buildAutopilotSetup(ctx, authority, keeper.address, depositLamports, delegation);
  if (instructions.length === 0) return { step: "ready" as const };
  return { step: "sign" as const, ...(await unsignedTransaction(config.rpcUrl, authority, instructions)) };
}

export async function autopilotRevokeTransaction(request: Request, authority: Authority) {
  await requireOwner(request, authority);
  enforce(revokeByWallet, `wallet:${authority}`);
  const { config, ctx } = phoenixContext();
  const delegation = await readDelegation(ctx, authority);
  if (!delegation || delegation.positionAuthority === String(authority)) return { step: "ready" as const };
  return { step: "sign" as const, ...(await unsignedTransaction(config.rpcUrl, authority, buildAutopilotRevoke(authority, delegation.traderAccount))) };
}
