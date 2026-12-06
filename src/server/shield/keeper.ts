import type { Authority } from "@ellipsis-labs/rise";
import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createKeyPairSignerFromPrivateKeyBytes,
  createSolanaRpc,
  createTransactionMessage,
  getBase58Decoder,
  getBase64EncodedWireTransaction,
  partiallySignTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Instruction,
  type KeyPairSigner,
  type Signature,
} from "@solana/kit";
import { autopilotActive, buildDelegatedOrder, readDelegation } from "@/lib/phoenix/delegation";
import { applyBps, BPS } from "@/lib/latch/units";
import { marketSummary, phoenixContext } from "@/server/latch-service";

// Latch's automation key for wallets on autopilot. It is the Phoenix position authority those wallets
// appointed: it signs and pays for latch and unlatch orders on their accounts and can never withdraw.
// Priority fees come from Helius's estimate so protection lands quickly when the network is busy.

const COMPUTE_UNITS = 400_000;
const MAX_PRIORITY_MICRO_LAMPORTS = 500_000;
const FALLBACK_PRIORITY_MICRO_LAMPORTS = 50_000;
const COMPUTE_BUDGET_PROGRAM = address("ComputeBudget111111111111111111111111111111");

let signer: Promise<KeyPairSigner> | null = null;

export function keeperConfigured(): boolean {
  return /^[0-9a-f]{64}$/i.test(process.env.LATCH_KEEPER_KEY ?? "");
}

export function keeperSigner(): Promise<KeyPairSigner> {
  if (!keeperConfigured()) throw new Error("LATCH_KEEPER_KEY is not set");
  signer ??= createKeyPairSignerFromPrivateKeyBytes(Buffer.from(process.env.LATCH_KEEPER_KEY!, "hex"));
  return signer;
}

export function u32le(value: number) {
  return [0, 8, 16, 24].map((s) => (value >> s) & 0xff);
}
export function u64le(value: bigint) {
  return Array.from({ length: 8 }, (_, i) => Number((value >> BigInt(8 * i)) & 0xffn));
}

export function clampPriority(estimate: number | null | undefined): number {
  if (typeof estimate !== "number" || !Number.isFinite(estimate) || estimate <= 0) return FALLBACK_PRIORITY_MICRO_LAMPORTS;
  return Math.min(MAX_PRIORITY_MICRO_LAMPORTS, Math.ceil(estimate));
}

// Helius's priority fee estimate for transactions touching these accounts, in micro-lamports per unit.
async function priorityFee(rpcUrl: string, accountKeys: string[]): Promise<number> {
  try {
    const response = await fetch(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getPriorityFeeEstimate",
        params: [{ accountKeys, options: { priorityLevel: "High", recommended: true } }],
      }),
      signal: AbortSignal.timeout(4_000),
    });
    const body = (await response.json()) as { result?: { priorityFeeEstimate?: number } };
    return clampPriority(body.result?.priorityFeeEstimate);
  } catch {
    return FALLBACK_PRIORITY_MICRO_LAMPORTS;
  }
}

export interface KeeperTransaction {
  signature: string;
  wire: string;
  // The last block height at which this transaction can still land.
  lastValidBlockHeight: bigint;
}

function signatureOf(wire: string): string {
  // The first signature in the wire format: 1 byte count, then 64 bytes.
  const bytes = Buffer.from(wire, "base64");
  return getBase58Decoder().decode(bytes.subarray(1, 65));
}

async function signAsKeeper(instructions: Instruction[], accountKeys: string[]): Promise<KeeperTransaction> {
  const keeper = await keeperSigner();
  const { config } = phoenixContext();
  const rpc = createSolanaRpc(config.rpcUrl);
  const price = await priorityFee(config.rpcUrl, accountKeys);
  const budget: Instruction[] = [
    { programAddress: COMPUTE_BUDGET_PROGRAM, data: Uint8Array.from([2, ...u32le(COMPUTE_UNITS)]) },
    { programAddress: COMPUTE_BUDGET_PROGRAM, data: Uint8Array.from([3, ...u64le(BigInt(price))]) },
  ];
  const { value } = await rpc.getLatestBlockhash().send();
  const compiled = compileTransaction(
    pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayer(keeper.address, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(value, m),
      (m) => appendTransactionMessageInstructions([...budget, ...instructions], m),
    ),
  );
  const signed = await partiallySignTransaction([keeper.keyPair], compiled);
  const wire = getBase64EncodedWireTransaction(signed);
  return { signature: signatureOf(wire), wire, lastValidBlockHeight: BigInt(value.lastValidBlockHeight) };
}

// Sends a transaction the keeper signed. Safe to call again with the same transaction.
export async function broadcast(tx: KeeperTransaction): Promise<void> {
  const rpc = createSolanaRpc(phoenixContext().config.rpcUrl);
  await rpc.sendTransaction(tx.wire as never, { encoding: "base64", maxRetries: 3n }).send();
}

export type Landing = "confirmed" | "failed" | "pending" | "expired";

// Where a keeper transaction stands, so a retry never sends a second latch while the first can land.
export async function keeperLanding(signature: string, lastValidBlockHeight: bigint): Promise<Landing> {
  const rpc = createSolanaRpc(phoenixContext().config.rpcUrl);
  const { value } = await rpc.getSignatureStatuses([signature as Signature], { searchTransactionHistory: true }).send();
  const status = value[0];
  if (status?.err) return "failed";
  if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") return "confirmed";
  const height = await rpc.getBlockHeight({ commitment: "confirmed" }).send();
  return BigInt(height) > lastValidBlockHeight ? "expired" : "pending";
}

export class AutopilotOff extends Error {}

// Signs (does not send) a latch of up to `lamports` from the SOL the owner keeps in their Phoenix account.
export async function keeperLatch(authority: Authority, lamports: bigint): Promise<KeeperTransaction & { hedgedLamports: bigint }> {
  const keeper = await keeperSigner();
  const { ctx } = phoenixContext();
  const delegation = await readDelegation(ctx, authority);
  if (!autopilotActive(delegation, keeper.address)) throw new AutopilotOff("Autopilot is off for this wallet.");
  const market = await marketSummary();
  const lot = BigInt(market.minimumLamports);
  const usable = lamports < delegation!.nativeSolLamports ? lamports : delegation!.nativeSolLamports;
  const baseLots = usable / lot;
  if (baseLots <= 0n) throw new RangeError("Not enough SOL in your Phoenix account to latch.");
  const worst = applyBps(BigInt(market.markPriceMicroUsd), BPS - BigInt(market.slippageBps));
  const instructions = await buildDelegatedOrder(ctx, authority, keeper.address as unknown as Authority, "open", baseLots, worst);
  const tx = await signAsKeeper(instructions, [String(delegation!.traderAccount), String(ctx.instructions.addresses.phoenixProgramAddress)]);
  return { ...tx, hedgedLamports: baseLots * lot };
}

// Signs (does not send) the close of the whole latch; the SOL stays in the owner's Phoenix account.
export async function keeperUnlatch(authority: Authority, shortBaseLots: bigint): Promise<KeeperTransaction> {
  const keeper = await keeperSigner();
  const { ctx } = phoenixContext();
  const delegation = await readDelegation(ctx, authority);
  if (!autopilotActive(delegation, keeper.address)) throw new AutopilotOff("Autopilot is off for this wallet.");
  const market = await marketSummary();
  const worst = applyBps(BigInt(market.markPriceMicroUsd), BPS + BigInt(market.slippageBps));
  const instructions = await buildDelegatedOrder(ctx, authority, keeper.address as unknown as Authority, "close", shortBaseLots, worst);
  return signAsKeeper(instructions, [String(delegation!.traderAccount), String(ctx.instructions.addresses.phoenixProgramAddress)]);
}
