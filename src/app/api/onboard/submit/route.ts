import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress, requireTransaction } from "@/server/http";
import { submitOnboardingTransaction } from "@/server/latch-service";
import { onboardByIp } from "@/server/onboard-limits";
import { clientIp, enforce } from "@/server/rate-limit";

// The per-wallet limit is applied in the service once the wallet's signature has been verified.
export async function POST(request: Request) {
  try {
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    enforce(onboardByIp, `ip:${clientIp(request)}`);
    const transaction = requireTransaction(body.transaction, "transaction");
    return json(await submitOnboardingTransaction(authority, transaction));
  } catch (error) {
    return handleError(error);
  }
}
