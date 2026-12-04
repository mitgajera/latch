import { createPublicKey, verify, type JsonWebKey, type KeyObject } from "node:crypto";
import { UserError } from "@/server/http";

// Proves that a request comes from the signed-in owner of a wallet: the Privy access token is checked
// against Privy's published key, then the user's linked wallets are read from Privy itself.

let keys: { at: number; byKid: Map<string, KeyObject> } | null = null;

async function verificationKey(appId: string, kid: string): Promise<KeyObject | null> {
  if (!keys || Date.now() - keys.at > 3_600_000 || !keys.byKid.has(kid)) {
    const response = await fetch(`https://auth.privy.io/api/v1/apps/${appId}/jwks.json`, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) throw new Error(`Privy keys answered ${response.status}`);
    const { keys: list } = (await response.json()) as { keys: (JsonWebKey & { kid: string })[] };
    keys = { at: Date.now(), byKid: new Map(list.map((jwk) => [jwk.kid, createPublicKey({ key: jwk, format: "jwk" })])) };
  }
  return keys.byKid.get(kid) ?? null;
}

// The user id (sub) of a valid Privy access token for this app, or null.
export async function verifyAccessToken(token: string, appId: string, now = Date.now()): Promise<string | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as { alg?: string; kid?: string };
    if (header.alg !== "ES256" || !header.kid) return null;
    const key = await verificationKey(appId, header.kid);
    if (!key) return null;
    const ok = verify("sha256", Buffer.from(`${parts[0]}.${parts[1]}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(parts[2], "base64url"));
    if (!ok) return null;
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { iss?: string; aud?: string | string[]; sub?: string; exp?: number };
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== "privy.io" || !audience.includes(appId) || typeof claims.sub !== "string") return null;
    if (typeof claims.exp !== "number" || claims.exp * 1000 < now) return null;
    return claims.sub;
  } catch {
    return null;
  }
}

interface LinkedAccount {
  type: string;
  address?: string;
  chain_type?: string;
  wallet_client_type?: string;
}

export interface OwnedWallet {
  embedded: boolean;
}

export async function ownedWallet(userId: string, address: string, appId: string, appSecret: string): Promise<OwnedWallet | null> {
  const response = await fetch(`https://auth.privy.io/api/v1/users/${encodeURIComponent(userId)}`, {
    headers: {
      authorization: `Basic ${Buffer.from(`${appId}:${appSecret}`).toString("base64")}`,
      "privy-app-id": appId,
    },
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error(`Privy user answered ${response.status}`);
  const { linked_accounts: accounts = [] } = (await response.json()) as { linked_accounts?: LinkedAccount[] };
  const wallet = accounts.find((a) => a.type === "wallet" && a.chain_type === "solana" && a.address === address);
  if (!wallet) return null;
  return { embedded: wallet.wallet_client_type === "privy" || wallet.wallet_client_type === "privy-v2" };
}

// The wallet the request may act for: signed in through Privy, and linked to that user.
export async function requireOwner(request: Request, address: string): Promise<OwnedWallet> {
  const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID;
  const appSecret = process.env.PRIVY_SECRET;
  if (!appId || !appSecret) throw new UserError("Event Shield is not available right now.", 503);
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const userId = token ? await verifyAccessToken(token, appId) : null;
  if (!userId) throw new UserError("Sign in again to use Event Shield.", 401);
  const wallet = await ownedWallet(userId, address, appId, appSecret);
  if (!wallet) throw new UserError("This wallet is not linked to your sign-in.", 403);
  return wallet;
}
