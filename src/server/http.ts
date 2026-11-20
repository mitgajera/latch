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

export async function asUserErrorAsync<T>(work: () => Promise<T>, status = 422): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof RangeError) throw new UserError(error.message, status);
    throw error;
  }
}

// A Solana transaction is at most 1232 bytes, which is 1644 characters of base64.
export function requireTransaction(value: unknown, name: string): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 1644 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new UserError(`${name} must be a base64 transaction`);
  }
  return value;
}

export function handleError(error: unknown): Response {
  if (error instanceof UserError) return json({ error: error.message }, error.status);
  console.error(error);
  if (error instanceof ConfigError) return json({ error: "The server is not configured correctly." }, 500);
  return json({ error: "Something went wrong talking to Phoenix. Please try again." }, 502);
}
