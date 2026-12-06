import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress, requireLamports, UserError } from "@/server/http";
import { clientIp, enforce, RateLimiter } from "@/server/rate-limit";
import { autopilotRevokeTransaction, autopilotSetupTransaction, autopilotStatus } from "@/server/shield/autopilot-service";

const byIp = new RateLimiter(60, 60_000);

// Autopilot status, or the transaction the owner signs to turn it on ({ action: "setup", lamports })
// or off ({ action: "revoke" }).
export async function POST(request: Request) {
  try {
    enforce(byIp, `ip:${clientIp(request)}`);
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    if (body.action === undefined) return json(await autopilotStatus(request, authority));
    if (body.action === "setup") {
      const lamports = body.lamports === "0" ? 0n : requireLamports(body.lamports, "lamports");
      return json(await autopilotSetupTransaction(request, authority, lamports));
    }
    if (body.action === "revoke") return json(await autopilotRevokeTransaction(request, authority));
    throw new UserError("action must be setup or revoke");
  } catch (error) {
    return handleError(error);
  }
}
