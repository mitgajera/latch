import { createPrivateKey, sign } from "node:crypto";

// Server-side signing for Latch wallets that the user has opted in to Event Shield. The user adds
// Latch's key quorum as a signer on their embedded wallet, limited by a policy made for that user
// alone: Phoenix instructions, and SOL moves only into their own Phoenix account. Plain REST, so no
// SDK is pulled into the server bundle.

const API = "https://api.privy.io";
const SOLANA_MAINNET = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";

export class PrivySignerError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export interface SignerConfig {
  appId: string;
  appSecret: string;
  signerId: string;
  // The key quorum's private key as Privy shows it: "wallet-auth:" followed by base64 PKCS#8.
  signerKey: string;
}

export function signerConfig(): SignerConfig | null {
  const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID;
  const appSecret = process.env.PRIVY_SECRET;
  const signerId = process.env.PRIVY_SIGNER_ID;
  const signerKey = process.env.PRIVY_SIGNER_KEY;
  if (!appId || !appSecret || !signerId || !signerKey) return null;
  return { appId, appSecret, signerId, signerKey };
}

// RFC 8785 canonical JSON for the values Privy requests contain: objects, arrays, strings, numbers,
// booleans and null.
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value)) throw new TypeError("non-finite number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export function authorizationSignature(config: SignerConfig, url: string, body: unknown, headers: Record<string, string>) {
  const payload = canonicalJson({ version: 1, method: "POST", url, body, headers });
  const der = config.signerKey.replace(/^wallet-auth:/, "");
  const key = createPrivateKey({ key: `-----BEGIN PRIVATE KEY-----\n${der}\n-----END PRIVATE KEY-----`, format: "pem" });
  return sign("sha256", Buffer.from(payload), key).toString("base64");
}

function basicAuth(config: SignerConfig) {
  return `Basic ${Buffer.from(`${config.appId}:${config.appSecret}`).toString("base64")}`;
}

async function call<T>(config: SignerConfig, path: string, body: unknown, opts: { signed?: boolean; idempotencyKey?: string } = {}) {
  const url = `${API}${path}`;
  const signedHeaders: Record<string, string> = { "privy-app-id": config.appId };
  if (opts.idempotencyKey) signedHeaders["privy-idempotency-key"] = opts.idempotencyKey;
  const headers: Record<string, string> = {
    ...signedHeaders,
    authorization: basicAuth(config),
    "content-type": "application/json",
  };
  if (opts.signed) headers["privy-authorization-signature"] = authorizationSignature(config, url, body, signedHeaders);
  const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new PrivySignerError(`Privy ${path} answered ${response.status}: ${text.slice(0, 300)}`, response.status);
  }
  return (await response.json()) as T;
}

interface PrivyWallet {
  id: string;
  address: string;
  chain_type: string;
  additional_signers?: { signer_id: string; override_policy_ids?: string[] }[];
}

export async function walletByAddress(config: SignerConfig, address: string): Promise<PrivyWallet | null> {
  try {
    return await call<PrivyWallet>(config, "/v1/wallets/address", { address });
  } catch (error) {
    if (error instanceof PrivySignerError && error.status === 404) return null;
    throw error;
  }
}

// The single policy Latch's signer carries on this wallet, or null when the signer is missing or
// carries no policy (which would give it full access, so it is never used that way).
export function latchSignerPolicy(config: SignerConfig, wallet: PrivyWallet): string | null {
  const signer = (wallet.additional_signers ?? []).find((s) => s.signer_id === config.signerId);
  const policies = signer?.override_policy_ids ?? [];
  return policies.length === 1 ? policies[0] : null;
}

export function shieldPolicy(phoenixProgram: string, traderAccount: string) {
  const methods = ["signAndSendTransaction"] as const;
  return {
    version: "1.0",
    name: `latch-shield-${traderAccount.slice(0, 8)}`,
    chain_type: "solana",
    rules: methods.flatMap((method) => [
      {
        name: "phoenix instructions",
        method,
        action: "ALLOW",
        conditions: [{ field_source: "solana_program_instruction", field: "programId", operator: "eq", value: phoenixProgram }],
      },
      {
        name: "sol into own phoenix account",
        method,
        action: "ALLOW",
        conditions: [
          { field_source: "solana_system_program_instruction", field: "instructionName", operator: "eq", value: "Transfer" },
          { field_source: "solana_system_program_instruction", field: "Transfer.to", operator: "eq", value: traderAccount },
        ],
      },
    ]),
  };
}

interface PolicyRule {
  name?: string;
  method?: string;
  action?: string;
  conditions?: { field_source?: string; field?: string; operator?: string; value?: unknown }[];
}

function ruleShape(rules: readonly PolicyRule[]) {
  return canonicalJson(
    rules.map((r) => ({
      method: r.method,
      action: r.action,
      conditions: (r.conditions ?? []).map((c) => ({ field_source: c.field_source, field: c.field, operator: c.operator, value: c.value })),
    })),
  );
}

// True when the policy on the wallet is exactly the one Latch makes for this trader account.
export async function isShieldPolicy(config: SignerConfig, policyId: string, phoenixProgram: string, traderAccount: string) {
  const response = await fetch(`${API}/v1/policies/${encodeURIComponent(policyId)}`, {
    headers: { authorization: basicAuth(config), "privy-app-id": config.appId },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return false;
  if (!response.ok) throw new PrivySignerError(`Privy policy answered ${response.status}`, response.status >= 500 ? response.status : undefined);
  const policy = (await response.json()) as { chain_type?: string; owner_id?: string | null; rules?: PolicyRule[] };
  // Owned by Latch's key quorum, so nobody else can widen it later.
  return policy.chain_type === "solana" && policy.owner_id === config.signerId && ruleShape(policy.rules ?? []) === ruleShape(shieldPolicy(phoenixProgram, traderAccount).rules);
}

export async function createShieldPolicy(config: SignerConfig, phoenixProgram: string, traderAccount: string) {
  const policy = await call<{ id: string }>(config, "/v1/policies", { ...shieldPolicy(phoenixProgram, traderAccount), owner_id: config.signerId });
  return policy.id;
}

export async function signAndSend(config: SignerConfig, walletId: string, transaction: string, referenceId: string) {
  const body = {
    method: "signAndSendTransaction",
    caip2: SOLANA_MAINNET,
    params: { transaction, encoding: "base64" },
  };
  const result = await call<{ data: { hash: string } }>(config, `/v1/wallets/${walletId}/rpc`, body, {
    signed: true,
    idempotencyKey: referenceId,
  });
  return result.data.hash;
}

