import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress } from "@/server/http";
import { clientIp, enforce, RateLimiter } from "@/server/rate-limit";
import { prepareSigner } from "@/server/shield/shield-service";

const byIp = new RateLimiter(10, 60_000);

// Makes the per-wallet policy the browser attaches to Latch's signer when Event Shield is turned on.
export async function POST(request: Request) {
  try {
    enforce(byIp, `ip:${clientIp(request)}`);
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    return json(await prepareSigner(request, authority));
  } catch (error) {
    return handleError(error);
  }
}
