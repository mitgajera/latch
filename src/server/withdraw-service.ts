import type { Authority } from "@ellipsis-labs/rise";
import { address, createSolanaRpc } from "@solana/kit";
import { checkWithdraw, WITHDRAW_FEE_LAMPORTS, withdrawInstructions } from "@/lib/solana/withdraw";
import { asUserError } from "./http";
import { phoenixContext, unsignedTransaction } from "./latch-service";

// An unsigned SOL transfer from the user's wallet to an address they chose, checked against the
// chain first: the wallet's balance, and what lives at the destination.
export async function withdrawTransaction(authority: Authority, destination: string, lamports: bigint) {
  const { config } = phoenixContext();
  const rpc = createSolanaRpc(config.rpcUrl);
  const [balance, info] = await Promise.all([
    rpc.getBalance(address(authority)).send(),
    rpc.getAccountInfo(address(destination), { encoding: "base64", dataSlice: { offset: 0, length: 0 } }).send(),
  ]);
  const account = info.value ? { owner: String(info.value.owner), executable: info.value.executable } : null;
  asUserError(() =>
    checkWithdraw({ sender: authority, destination, lamports, walletLamports: balance.value, destinationAccount: account }),
  );
  const built = await unsignedTransaction(config.rpcUrl, authority, withdrawInstructions(authority, destination, lamports));
  return { ...built, lamports, feeLamports: WITHDRAW_FEE_LAMPORTS, newAddress: account === null };
}
