import { createHash, createHmac, generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { authorizationSignature, canonicalJson, latchSignerPolicy, shieldPolicy, type SignerConfig } from "./privy-signer";
import { callbackOrigin, verifyQStash, type QStashConfig } from "./qstash";
import { LOCK_LEAD_MS, MAX_AHEAD_MS, shieldWindow } from "./shield-service";

describe("canonicalJson", () => {
  it("sorts keys at every level and drops undefined", () => {
    expect(canonicalJson({ b: 1, a: { d: [true, null], c: "x" }, e: undefined })).toBe('{"a":{"c":"x","d":[true,null]},"b":1}');
  });
  it("refuses numbers JSON cannot carry", () => {
    expect(() => canonicalJson({ a: Number.NaN })).toThrow();
  });
});

describe("authorizationSignature", () => {
  it("signs the canonical request with the key quorum's P-256 key", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const pkcs8 = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
    const config: SignerConfig = { appId: "app", appSecret: "s", signerId: "q", signerKey: `wallet-auth:${pkcs8}` };
    const body = { method: "signAndSendTransaction", params: { transaction: "AA==", encoding: "base64" } };
    const headers = { "privy-app-id": "app" };
    const signature = authorizationSignature(config, "https://api.privy.io/v1/wallets/w/rpc", body, headers);
    const payload = canonicalJson({ version: 1, method: "POST", url: "https://api.privy.io/v1/wallets/w/rpc", body, headers });
    expect(verify("sha256", Buffer.from(payload), publicKey, Buffer.from(signature, "base64"))).toBe(true);
    // Any change to the body breaks it.
    const other = canonicalJson({ version: 1, method: "POST", url: "https://api.privy.io/v1/wallets/w/rpc", body: { ...body, method: "x" }, headers });
    expect(verify("sha256", Buffer.from(other), publicKey, Buffer.from(signature, "base64"))).toBe(false);
  });
});

describe("shieldPolicy", () => {
  it("allows only Phoenix instructions and SOL into the user's own Phoenix account", () => {
    const policy = shieldPolicy("Phoenix1111", "Trader1111");
    expect(policy.chain_type).toBe("solana");
    expect(policy.rules.every((r) => r.method === "signAndSendTransaction" && r.action === "ALLOW")).toBe(true);
    const values = policy.rules.flatMap((r) => r.conditions.map((c) => `${c.field}=${c.value}`));
    expect(values).toEqual(["programId=Phoenix1111", "instructionName=Transfer", "Transfer.to=Trader1111"]);
  });
});

describe("latchSignerPolicy", () => {
  const config = { signerId: "latch" } as SignerConfig;
  const wallet = (signers: { signer_id: string; override_policy_ids?: string[] }[]) => ({ id: "w", address: "a", chain_type: "solana", additional_signers: signers });
  it("returns the one policy on Latch's signer", () => {
    expect(latchSignerPolicy(config, wallet([{ signer_id: "latch", override_policy_ids: ["p"] }]))).toBe("p");
  });
  it("refuses a missing signer, a signer with no policy (full access) or several", () => {
    expect(latchSignerPolicy(config, wallet([]))).toBeNull();
    expect(latchSignerPolicy(config, wallet([{ signer_id: "other", override_policy_ids: ["p"] }]))).toBeNull();
    expect(latchSignerPolicy(config, wallet([{ signer_id: "latch" }]))).toBeNull();
    expect(latchSignerPolicy(config, wallet([{ signer_id: "latch", override_policy_ids: ["p", "q"] }]))).toBeNull();
  });
});

describe("verifyQStash", () => {
  const config: QStashConfig = { baseUrl: "https://qstash.upstash.io", token: "t", currentSigningKey: "current", nextSigningKey: "next" };
  const url = "https://latch.example/api/shield/run";
  const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");
  function token(key: string, claims: Record<string, unknown>, alg = "HS256") {
    const head = b64(JSON.stringify({ alg, typ: "JWT" }));
    const payload = b64(JSON.stringify(claims));
    const sig = createHmac("sha256", key).update(`${head}.${payload}`).digest("base64url");
    return `${head}.${payload}.${sig}`;
  }
  const now = 1_800_000_000_000;
  const body = '{"id":"x","phase":"lock"}';
  const claims = { iss: "Upstash", sub: url, exp: now / 1000 + 300, nbf: now / 1000, body: createHash("sha256").update(body).digest("base64url") };

  it("accepts a call signed with the current or next key", () => {
    expect(verifyQStash(config, token("current", claims), body, url, now)).toBe(true);
    expect(verifyQStash(config, token("next", claims), body, url, now)).toBe(true);
  });
  it("refuses another key, another body, another url, an expired call or no signature", () => {
    expect(verifyQStash(config, token("stranger", claims), body, url, now)).toBe(false);
    expect(verifyQStash(config, token("current", claims), '{"id":"y","phase":"lock"}', url, now)).toBe(false);
    expect(verifyQStash(config, token("current", claims), body, "https://evil.example/api/shield/run", now)).toBe(false);
    expect(verifyQStash(config, token("current", claims), body, url, now + 600_000)).toBe(false);
    expect(verifyQStash(config, token("current", claims, "none"), body, url, now)).toBe(false);
    expect(verifyQStash(config, null, body, url, now)).toBe(false);
  });
});

describe("shieldWindow", () => {
  const event = { id: "e", kind: "rates" as const, title: "Fed", at: 1_800_000_000_000, detail: "", tentative: false, kalshiEvent: "" };
  it("latches 30 minutes before and unlatches the chosen hours after", () => {
    const { lockAt, unlockAt } = shieldWindow(event, 2);
    expect(event.at - lockAt.getTime()).toBe(LOCK_LEAD_MS);
    expect(unlockAt.getTime() - event.at).toBe(2 * 3_600_000);
  });
  it("keeps the longest window inside what the scheduler can reach", () => {
    expect(LOCK_LEAD_MS + 24 * 3_600_000).toBeLessThan(MAX_AHEAD_MS);
  });
});

describe("callbackOrigin", () => {
  it("prefers LATCH_PUBLIC_URL, then the Vercel production domain, then the app URL", () => {
    expect(callbackOrigin({ LATCH_PUBLIC_URL: "https://a.example/", VERCEL_PROJECT_PRODUCTION_URL: "b.example" })).toBe("https://a.example");
    expect(callbackOrigin({ VERCEL_PROJECT_PRODUCTION_URL: "latch-finance.vercel.app", NEXT_PUBLIC_APP_URL: "https://old.example" })).toBe(
      "https://latch-finance.vercel.app",
    );
    expect(callbackOrigin({ NEXT_PUBLIC_APP_URL: "https://c.example/app" })).toBe("https://c.example");
    expect(callbackOrigin({ PORT: "3001" })).toBe("http://localhost:3001");
  });
});
