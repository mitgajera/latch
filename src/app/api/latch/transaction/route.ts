import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress, requireLamports } from "@/server/http";
import { latchTransaction } from "@/server/latch-service";

export async function POST(request: Request) {
  try {
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    const lamports = requireLamports(body.lamports, "lamports");
    return json(await latchTransaction(authority, lamports));
  } catch (error) {
    return handleError(error);
  }
}
