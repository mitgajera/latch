import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress, requireLamports } from "@/server/http";
import { previewLatch } from "@/server/latch-service";

export async function POST(request: Request) {
  try {
    const body = await readBody(request);
    const lamports = requireLamports(body.lamports, "lamports");
    const authority = body.authority === undefined ? null : (requireAddress(body.authority, "authority") as Authority);
    return json(await previewLatch(authority, lamports));
  } catch (error) {
    return handleError(error);
  }
}
