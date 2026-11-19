import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress } from "@/server/http";
import { unlatchTransaction } from "@/server/latch-service";

export async function POST(request: Request) {
  try {
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    return json(await unlatchTransaction(authority));
  } catch (error) {
    return handleError(error);
  }
}
