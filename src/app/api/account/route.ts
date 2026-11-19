import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress } from "@/server/http";
import { accountSummary } from "@/server/latch-service";

export async function POST(request: Request) {
  try {
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    return json(await accountSummary(authority));
  } catch (error) {
    return handleError(error);
  }
}
