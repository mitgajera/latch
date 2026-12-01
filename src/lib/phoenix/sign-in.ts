// Phoenix signs a wallet in by having it sign a short text message (no transaction). Its exact shape:
//
//   phoenix-wallet-login-v1
//   wallet:<base58 wallet address>
//   nonce:<nonce id>
//   expires_at:<RFC 3339 time>
//
// The browser checks a message against this shape before asking the wallet to sign it, so the server can
// never get anything else signed: not another wallet's login, not a transaction's bytes.

export interface PhoenixSignInChallenge {
  nonceId: string;
  message: string;
}

const NONCE_ID = /^nonce-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EXPIRES_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

export function isPhoenixSignInMessage(challenge: PhoenixSignInChallenge, wallet: string): boolean {
  const { nonceId, message } = challenge;
  if (!NONCE_ID.test(nonceId) || message.length > 400) return false;
  const lines = message.split("\n");
  if (lines.length !== 4) return false;
  const [version, walletLine, nonceLine, expiresLine] = lines;
  return (
    version === "phoenix-wallet-login-v1" &&
    walletLine === `wallet:${wallet}` &&
    nonceLine === `nonce:${nonceId}` &&
    expiresLine.startsWith("expires_at:") &&
    EXPIRES_AT.test(expiresLine.slice("expires_at:".length))
  );
}
