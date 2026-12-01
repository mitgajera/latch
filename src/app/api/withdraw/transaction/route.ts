import type { Authority } from "@ellipsis-labs/rise";
import { ConfigError, handleError, json, readBody, requireAddress, requireLamports, UserError } from "@/server/http";
import { clientIp, enforce } from "@/server/rate-limit";
import { withdrawByIp } from "@/server/withdraw-limits";
import { withdrawTransaction } from "@/server/withdraw-service";

export async function POST(request: Request) {
  try {
    enforce(withdrawByIp, `ip:${clientIp(request)}`);
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    const destination = requireAddress(body.destination, "destination");
    const lamports = requireLamports(body.lamports, "lamports");
    return json(await withdrawTransaction(authority, destination, lamports));
  } catch (error) {
    if (error instanceof UserError || error instanceof ConfigError) return handleError(error);
    // Anything else here is a failed chain read, not Phoenix.
    console.error(error);
    return json({ error: "Could not reach the Solana network. Nothing was sent. Please try again." }, 502);
  }
}
