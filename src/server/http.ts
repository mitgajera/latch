import { isAddress } from "@solana/kit";

export class BadRequest extends Error {}

export function json(data: unknown, status = 200): Response {
  const body = JSON.stringify(data, (_key, value) => (typeof value === "bigint" ? value.toString() : value));
  return new Response(body, { status, headers: { "content-type": "application/json" } });
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {}
  throw new BadRequest("request body must be a JSON object");
}

export function requireAddress(value: unknown, name: string): string {
  if (typeof value !== "string" || !isAddress(value)) throw new BadRequest(`${name} must be a Solana address`);
  return value;
}

export function requireLamports(value: unknown, name: string): bigint {
  if (typeof value !== "string" || !/^[1-9]\d{0,18}$/.test(value)) {
    throw new BadRequest(`${name} must be a positive whole number of lamports, as a string`);
  }
  return BigInt(value);
}

export function handleError(error: unknown): Response {
  if (error instanceof BadRequest) return json({ error: error.message }, 400);
  if (error instanceof RangeError) return json({ error: error.message }, 422);
  console.error(error);
  return json({ error: "Something went wrong talking to Phoenix. Please try again." }, 502);
}
