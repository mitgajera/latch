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
const EXPIRES_AT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,9})?(Z|[+-](\d{2}):(\d{2}))$/;

// An RFC 3339 time as milliseconds, or NaN unless every field is a real calendar value. Date.parse alone
// would roll an impossible date such as 30 February forward instead of refusing it.
function strictTime(text: string): number {
  const match = EXPIRES_AT.exec(text);
  if (!match) return NaN;
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number);
  const [offsetHour, offsetMinute] = [Number(match[9] ?? 0), Number(match[10] ?? 0)];
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth) return NaN;
  if (hour > 23 || minute > 59 || second > 59 || offsetHour > 23 || offsetMinute > 59) return NaN;
  return Date.parse(text);
}

const MINUTE = 60_000;
// Phoenix's logins last a few minutes. One that already expired, or that claims to last much longer,
// is not one Phoenix just gave out. A little clock drift on either side is allowed.
const CLOCK_DRIFT_MS = 2 * MINUTE;
const MAX_LIFETIME_MS = 15 * MINUTE;

export function isPhoenixSignInMessage(challenge: PhoenixSignInChallenge, wallet: string, now = Date.now()): boolean {
  const { nonceId, message } = challenge;
  if (!NONCE_ID.test(nonceId) || message.length > 400) return false;
  const lines = message.split("\n");
  if (lines.length !== 4) return false;
  const [version, walletLine, nonceLine, expiresLine] = lines;
  if (version !== "phoenix-wallet-login-v1" || walletLine !== `wallet:${wallet}` || nonceLine !== `nonce:${nonceId}`) return false;
  if (!expiresLine.startsWith("expires_at:")) return false;
  const expires = strictTime(expiresLine.slice("expires_at:".length));
  return Number.isFinite(expires) && expires > now - CLOCK_DRIFT_MS && expires < now + MAX_LIFETIME_MS + CLOCK_DRIFT_MS;
}
