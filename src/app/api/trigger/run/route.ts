import { qstashConfig, verifyQStash } from "@/server/shield/qstash";
import { runTriggers, triggerCallbackUrl } from "@/server/shield/trigger-service";

export const maxDuration = 60;

// Called by QStash every five minutes. Only a correctly signed call is acted on.
export async function POST(request: Request) {
  const config = qstashConfig();
  if (!config) return new Response("not configured", { status: 503 });
  const raw = await request.text();
  if (!verifyQStash(config, request.headers.get("upstash-signature"), raw, triggerCallbackUrl())) {
    return new Response("bad signature", { status: 401 });
  }
  try {
    return Response.json(await runTriggers());
  } catch (error) {
    console.error("trigger run failed", error);
    return new Response("retry", { status: 503 });
  }
}
