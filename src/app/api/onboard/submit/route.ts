import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress, requireTransaction } from "@/server/http";
import { submitOnboardingTransaction } from "@/server/latch-service";

export async function POST(request: Request) {
  try {
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    const transaction = requireTransaction(body.transaction, "transaction");
    return json(await submitOnboardingTransaction(authority, transaction));
  } catch (error) {
    return handleError(error);
  }
}
