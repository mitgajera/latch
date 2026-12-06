import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress } from "@/server/http";
import { clientIp, enforce, RateLimiter } from "@/server/rate-limit";
import { protectedMoments } from "@/server/shield/moments-service";

const byIp = new RateLimiter(60, 60_000);

export async function POST(request: Request) {
  try {
    enforce(byIp, `ip:${clientIp(request)}`);
    const body = await readBody(request);
    return json(await protectedMoments(request, requireAddress(body.authority, "authority") as Authority));
  } catch (error) {
    return handleError(error);
  }
}
