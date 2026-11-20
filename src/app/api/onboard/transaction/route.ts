import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress } from "@/server/http";
import { onboardingTransaction } from "@/server/latch-service";
import { onboardByIp, onboardByWallet } from "@/server/onboard-limits";
import { clientIp, enforce } from "@/server/rate-limit";

export async function POST(request: Request) {
  try {
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    enforce(onboardByIp, `ip:${clientIp(request)}`);
    enforce(onboardByWallet, `wallet:${authority}`);
    return json(await onboardingTransaction(authority));
  } catch (error) {
    return handleError(error);
  }
}
