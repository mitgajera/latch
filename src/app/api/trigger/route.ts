import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress, requireLamports, UserError } from "@/server/http";
import { clientIp, enforce, RateLimiter } from "@/server/rate-limit";
import { createTrigger, triggerOverview } from "@/server/shield/trigger-service";

const byIp = new RateLimiter(60, 60_000);

// Read the wallet's automatic protection and the live odds, or set one up with { kind, ... }.
export async function POST(request: Request) {
  try {
    enforce(byIp, `ip:${clientIp(request)}`);
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    if (body.kind === undefined) return json(await triggerOverview(request, authority));
    if (body.kind !== "odds" && body.kind !== "price" && body.kind !== "earn") throw new UserError("kind must be odds, price or earn");
    if (typeof body.dropPercent !== "number" || typeof body.maxHours !== "number") throw new UserError("dropPercent and maxHours must be numbers");
    const thresholdPercent = body.kind === "price" ? null : body.thresholdPercent;
    if (body.kind !== "price" && typeof thresholdPercent !== "number") throw new UserError("thresholdPercent must be a number");
    return json(
      await createTrigger(request, authority, {
        kind: body.kind,
        dropPercent: body.dropPercent,
        thresholdPercent: thresholdPercent as number | null,
        lamports: requireLamports(body.lamports, "lamports"),
        maxHours: body.maxHours,
      }),
    );
  } catch (error) {
    return handleError(error);
  }
}
