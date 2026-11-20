import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress } from "@/server/http";
import { onboardingTransaction } from "@/server/latch-service";
import { onboardByIp } from "@/server/onboard-limits";
import { clientIp, enforce } from "@/server/rate-limit";

// Anyone may ask to build a setup for any address, so only the caller's IP is limited here; a
// per-wallet limit would let strangers lock a wallet out of its own setup.
export async function POST(request: Request) {
  try {
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    enforce(onboardByIp, `ip:${clientIp(request)}`);
    return json(await onboardingTransaction(authority));
  } catch (error) {
    return handleError(error);
  }
}
