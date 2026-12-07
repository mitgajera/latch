import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { staticOrigin } from "@/lib/page-metadata";

// Upstash QStash delivers an HTTP call to Latch at an exact future time, so Event Shield needs no
// server of its own. Plain REST; the callback is checked against QStash's signing keys.


export interface QStashConfig {
  // The account's own region endpoint, for example the EU one; QSTASH_URL as Upstash shows it.
  baseUrl: string;
  token: string;
  currentSigningKey: string;
  nextSigningKey: string;
}

export function qstashConfig(): QStashConfig | null {
  const token = process.env.QSTASH_TOKEN;
  const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
  const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY;
  if (!token || !currentSigningKey || !nextSigningKey) return null;
  const baseUrl = (process.env.QSTASH_URL ?? "https://qstash.upstash.io").replace(/\/$/, "");
  if (!/^https:\/\/qstash[a-z0-9.-]*\.upstash\.io$/.test(baseUrl)) return null;
  return { baseUrl, token, currentSigningKey, nextSigningKey };
}

export async function publishAt(config: QStashConfig, url: string, body: unknown, at: Date): Promise<string> {
  const response = await fetch(`${config.baseUrl}/v2/publish/${url}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.token}`,
      "content-type": "application/json",
      "upstash-not-before": String(Math.floor(at.getTime() / 1000)),
      // A lock or unlock that keeps failing is better left to the user than retried for hours.
      "upstash-retries": "3",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`QStash publish answered ${response.status}`);
  const { messageId } = (await response.json()) as { messageId: string };
  return messageId;
}

export async function cancelMessage(config: QStashConfig, messageId: string): Promise<void> {
  const response = await fetch(`${config.baseUrl}/v2/messages/${encodeURIComponent(messageId)}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${config.token}` },
    signal: AbortSignal.timeout(10_000),
  });
  // Already delivered or gone: nothing left to cancel.
  if (!response.ok && response.status !== 404) throw new Error(`QStash cancel answered ${response.status}`);
}

function base64url(data: Buffer): string {
  return data.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function checkWithKey(token: string, key: string, rawBody: string, url: string, nowSeconds: number): boolean {
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [header, payload, signature] = parts;
  const expected = Buffer.from(base64url(createHmac("sha256", key).update(`${header}.${payload}`).digest()));
  const given = Buffer.from(signature.replace(/=+$/, ""));
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
  let claims: { iss?: string; sub?: string; exp?: number; nbf?: number; body?: string };
  try {
    const head = JSON.parse(Buffer.from(header, "base64url").toString("utf8")) as { alg?: string };
    if (head.alg !== "HS256") return false;
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return false;
  }
  if (claims.iss !== "Upstash" || claims.sub !== url) return false;
  if (typeof claims.exp !== "number" || claims.exp < nowSeconds) return false;
  if (typeof claims.nbf === "number" && claims.nbf > nowSeconds + 60) return false;
  const bodyHash = base64url(createHash("sha256").update(rawBody).digest());
  return (claims.body ?? "").replace(/=+$/, "") === bodyHash;
}

export function verifyQStash(config: QStashConfig, token: string | null, rawBody: string, url: string, now = Date.now()) {
  if (!token) return false;
  const nowSeconds = Math.floor(now / 1000);
  return (
    checkWithKey(token, config.currentSigningKey, rawBody, url, nowSeconds) ||
    checkWithKey(token, config.nextSigningKey, rawBody, url, nowSeconds)
  );
}

// Where QStash calls back: LATCH_PUBLIC_URL when set, then the project's production domain from Vercel,
// so a domain change moves the callbacks with it. Each callback checks its signature against this.
export function callbackOrigin(env: Record<string, string | undefined> = process.env): string {
  return staticOrigin({
    NEXT_PUBLIC_APP_URL: env.LATCH_PUBLIC_URL || (env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`) || env.NEXT_PUBLIC_APP_URL,
    PORT: env.PORT,
  }).origin;
}

// Creates or replaces a recurring call; the same id always names the same schedule.
export async function upsertSchedule(config: QStashConfig, id: string, url: string, cron: string): Promise<void> {
  const response = await fetch(`${config.baseUrl}/v2/schedules/${url}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.token}`,
      "upstash-cron": cron,
      "upstash-schedule-id": id,
      "upstash-retries": "2",
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`QStash schedule answered ${response.status}`);
}
