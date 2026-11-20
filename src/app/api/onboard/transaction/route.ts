import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress } from "@/server/http";
import { onboardingTransaction } from "@/server/latch-service";

export async function POST(request: Request) {
  try {
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    return json(await onboardingTransaction(authority));
  } catch (error) {
    return handleError(error);
  }
}
