import { qstashConfig, verifyQStash } from "@/server/shield/qstash";
import { guardCallbackUrl, runGuard } from "@/server/shield/guard-service";

export const maxDuration = 60;

// Called by QStash once an hour. Only a correctly signed call is acted on.
export async function POST(request: Request) {
  const config = qstashConfig();
  if (!config) return new Response("not configured", { status: 503 });
  const raw = await request.text();
  if (!verifyQStash(config, request.headers.get("upstash-signature"), raw, guardCallbackUrl())) {
    return new Response("bad signature", { status: 401 });
  }
  try {
    return Response.json(await runGuard());
  } catch (error) {
    console.error("guard run failed", error);
    return new Response("retry", { status: 503 });
  }
}
