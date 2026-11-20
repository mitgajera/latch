import { ConfigError, UserError } from "./http";

// Solana Actions spec 2.4. Allow-origin * belongs only on the Actions routes and actions.json.
export const ACTION_VERSION = "2.4";
export const SOLANA_MAINNET = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";

export const ACTION_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": ACTION_VERSION,
  "X-Blockchain-Ids": SOLANA_MAINNET,
};

export function actionJson(data: unknown, status = 200): Response {
  const body = JSON.stringify(data, (_key, value) => (typeof value === "bigint" ? value.toString() : value));
  return new Response(body, { status, headers: { ...ACTION_HEADERS, "Content-Type": "application/json" } });
}

// Errors follow the spec's ActionError shape, { message }, so Blink clients can show them.
export function actionError(message: string, status: number): Response {
  return actionJson({ message }, status);
}

export function handleActionError(error: unknown): Response {
  if (error instanceof UserError) return actionError(error.message, error.status);
  console.error(error);
  if (error instanceof ConfigError) return actionError("Latch is not configured correctly right now.", 500);
  return actionError("Something went wrong building your Latch. Please try again.", 502);
}
