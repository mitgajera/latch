import type { Authority } from "@ellipsis-labs/rise";
import { handleError, json, readBody, requireAddress, UserError } from "@/server/http";
import { unlatchTransaction, type PhoenixSignIn } from "@/server/latch-service";
import { clientIp, enforce } from "@/server/rate-limit";
import { phoenixSignInByWallet, unlatchByIp } from "@/server/unlatch-limits";

const NONCE_ID = /^nonce-[0-9a-f-]{36}$/;
// A 64 byte ed25519 signature in base58 is 86 to 88 characters.
const BASE58_SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{80,90}$/;

// Optional: the wallet's signature over Phoenix's login message, sent back after a "login-needed" answer.
function readSignIn(value: unknown): PhoenixSignIn | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "object" || value === null) throw new UserError("phoenixSignIn must be an object");
  const { nonceId, signature } = value as Record<string, unknown>;
  if (typeof nonceId !== "string" || !NONCE_ID.test(nonceId)) throw new UserError("phoenixSignIn.nonceId is not a Phoenix nonce");
  if (typeof signature !== "string" || !BASE58_SIGNATURE.test(signature)) throw new UserError("phoenixSignIn.signature must be a base58 signature");
  return { nonceId, signature };
}

// Optional: the share of the latch to unlatch, out of 10 000. Only the slider's steps are taken.
function readShare(value: unknown): bigint | undefined {
  if (value === undefined) return undefined;
  if (value !== "2500" && value !== "5000" && value !== "7500" && value !== "10000") {
    throw new UserError("shareBps must be 2500, 5000, 7500 or 10000");
  }
  return BigInt(value);
}

export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    enforce(unlatchByIp, `ip:${ip}`);
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    const signIn = readSignIn(body.phoenixSignIn);
    const shareBps = readShare(body.shareBps);
    // Keyed by caller and wallet together: the wallet in the request is not proven here, so a wallet-only
    // key would let anyone use up someone else's sign-in attempts.
    if (signIn) enforce(phoenixSignInByWallet, `ip:${ip}:wallet:${authority}`);
    return json(await unlatchTransaction(authority, signIn, shareBps));
  } catch (error) {
    return handleError(error);
  }
}
