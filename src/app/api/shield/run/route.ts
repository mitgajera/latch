import { qstashConfig, verifyQStash } from "@/server/shield/qstash";
import { runShield } from "@/server/shield/shield-service";

export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Called by QStash at a shield's lock and unlock times. Only a correctly signed call is acted on.
export async function POST(request: Request) {
  const config = qstashConfig();
  if (!config) return new Response("not configured", { status: 503 });
  const raw = await request.text();
  const origin = (process.env.LATCH_PUBLIC_URL ?? "https://latch-two-tau.vercel.app").replace(/\/$/, "");
  if (!verifyQStash(config, request.headers.get("upstash-signature"), raw, `${origin}/api/shield/run`)) {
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
  const outcome = await runShield(body.id, body.phase);
  // Every outcome is final for this message: failures are recorded on the shield, not retried.
  return Response.json({ outcome });
}
