import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress, requireLamports, UserError } from "@/server/http";
import { clientIp, enforce, RateLimiter } from "@/server/rate-limit";
import { createShield, shieldOverview } from "@/server/shield/shield-service";

const byIp = new RateLimiter(60, 60_000);

// Read: the wallet's shields, the moments it can shield and whether its signer is on.
// Write: a new shield for one moment.
export async function POST(request: Request) {
  try {
    enforce(byIp, `ip:${clientIp(request)}`);
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    if (body.eventId === undefined) return json(await shieldOverview(request, authority));
    if (typeof body.eventId !== "string" || body.eventId.length > 64) throw new UserError("eventId must be a moment id");
    const lamports = requireLamports(body.lamports, "lamports");
    if (typeof body.unlockAfterHours !== "number") throw new UserError("unlockAfterHours must be a number");
    return json(await createShield(request, authority, body.eventId, lamports, body.unlockAfterHours));
  } catch (error) {
    return handleError(error);
  }
}
