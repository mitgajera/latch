import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress, requireLamports } from "@/server/http";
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
    return handleError(error);
  }
}
