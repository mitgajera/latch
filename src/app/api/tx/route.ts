import { createSolanaRpc, type Signature } from "@solana/kit";
import { serverConfig } from "@/server/env";
import { handleError, json, readBody, UserError } from "@/server/http";
import { clientIp, enforce, RateLimiter } from "@/server/rate-limit";

// The browser asks here whether a transaction it sent has landed. Wallets confirm through Solana's
// public endpoint, which often times out after the transaction is already in; this reads Latch's own.
const byIp = new RateLimiter(240, 60_000);
const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{80,90}$/;

export async function POST(request: Request) {
  try {
    enforce(byIp, `ip:${clientIp(request)}`);
    const body = await readBody(request);
    if (typeof body.signature !== "string" || !SIGNATURE.test(body.signature)) throw new UserError("signature must be a transaction signature");
    const rpc = createSolanaRpc(serverConfig().rpcUrl);
    const { value } = await rpc.getSignatureStatuses([body.signature as Signature]).send();
    const status = value[0];
    if (!status) return json({ status: "pending" });
    if (status.err) return json({ status: "failed" });
    return json({ status: status.confirmationStatus === "processed" ? "pending" : "confirmed" });
  } catch (error) {
    return handleError(error);
  }
}
