import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress, UserError } from "@/server/http";
import { clientIp, enforce, RateLimiter } from "@/server/rate-limit";
import { guardOverview, toggleGuard } from "@/server/shield/guard-service";

const byIp = new RateLimiter(60, 60_000);

// Read the wallet's earnings guard, or turn it on or off with { enabled }.
export async function POST(request: Request) {
  try {
    enforce(byIp, `ip:${clientIp(request)}`);
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    if (body.enabled === undefined) return json(await guardOverview(request, authority));
    if (typeof body.enabled !== "boolean") throw new UserError("enabled must be true or false");
    return json(await toggleGuard(request, authority, body.enabled));
  } catch (error) {
    return handleError(error);
  }
}
