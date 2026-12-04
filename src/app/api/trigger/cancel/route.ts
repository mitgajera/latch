import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress, UserError } from "@/server/http";
import { clientIp, enforce, RateLimiter } from "@/server/rate-limit";
import { cancelTrigger } from "@/server/shield/trigger-service";

const byIp = new RateLimiter(30, 60_000);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function POST(request: Request) {
  try {
    enforce(byIp, `ip:${clientIp(request)}`);
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    if (typeof body.id !== "string" || !UUID.test(body.id)) throw new UserError("id must be a trigger id");
    return json(await cancelTrigger(request, authority, body.id));
  } catch (error) {
    return handleError(error);
  }
}
