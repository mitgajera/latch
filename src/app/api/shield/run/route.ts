import { qstashConfig, verifyQStash } from "@/server/shield/qstash";
import { RetryLater, runShield, shieldCallbackUrl } from "@/server/shield/shield-service";

export const maxDuration = 60;


const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Called by QStash at a shield's lock and unlock times. Only a correctly signed call is acted on.
export async function POST(request: Request) {
  const config = qstashConfig();
  if (!config) return new Response("not configured", { status: 503 });
  const raw = await request.text();
  if (!verifyQStash(config, request.headers.get("upstash-signature"), raw, shieldCallbackUrl())) {
    return new Response("bad signature", { status: 401 });
  }
  let body: { id?: unknown; phase?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("bad body", { status: 400 });
  }
  if (typeof body.id !== "string" || !UUID.test(body.id) || (body.phase !== "lock" && body.phase !== "unlock")) {
    return new Response("bad body", { status: 400 });
  }
  // QStash is told to retry three times; the last delivery records a failure instead of asking again.
  const lastAttempt = Number(request.headers.get("upstash-retried") ?? "0") >= 3;
  try {
    return Response.json({ outcome: await runShield(body.id, body.phase, lastAttempt) });
  } catch (error) {
    if (!(error instanceof RetryLater)) console.error("shield run failed", error);
    return new Response("retry", { status: 503 });
  }
}
