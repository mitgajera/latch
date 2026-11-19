import { isAddress } from "@solana/kit";

export class UserError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export class ConfigError extends Error {}

export function json(data: unknown, status = 200): Response {
  const body = JSON.stringify(data, (_key, value) => (typeof value === "bigint" ? value.toString() : value));
  return new Response(body, { status, headers: { "content-type": "application/json" } });
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {}
  throw new UserError("request body must be a JSON object");
}

export function requireAddress(value: unknown, name: string): string {
  if (typeof value !== "string" || !isAddress(value)) throw new UserError(`${name} must be a Solana address`);
  return value;
}

export function requireLamports(value: unknown, name: string): bigint {
  if (typeof value !== "string" || !/^[1-9]\d{0,18}$/.test(value)) {
    throw new UserError(`${name} must be a positive whole number of lamports, as a string`);
  }
  return BigInt(value);
}

export function asUserError<T>(work: () => T, status = 422): T {
  try {
    return work();
  } catch (error) {
    if (error instanceof RangeError) throw new UserError(error.message, status);
    throw error;
  }
}

export function handleError(error: unknown): Response {
  if (error instanceof UserError) return json({ error: error.message }, error.status);
  console.error(error);
  if (error instanceof ConfigError) return json({ error: "The server is not configured correctly." }, 500);
  return json({ error: "Something went wrong talking to Phoenix. Please try again." }, 502);
}
