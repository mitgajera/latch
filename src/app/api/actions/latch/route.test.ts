import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserError } from "@/server/http";
import { RateLimiter } from "@/server/rate-limit";

const latchTransaction = vi.hoisted(() => vi.fn());
vi.mock("@/server/latch-service", () => ({ latchTransaction }));

// Fresh limiters for every test, with the production limits.
const limits = vi.hoisted(() => ({ ip: null as unknown, wallet: null as unknown }));
vi.mock("@/server/action-limits", async (original) => {
  const real = await original<typeof import("@/server/action-limits")>();
  return {
    get actionsByIp() {
      return limits.ip ?? real.actionsByIp;
    },
    get actionsByWallet() {
      return limits.wallet ?? real.actionsByWallet;
    },
  };
});

const { GET, OPTIONS, POST } = await import("./route");
const actionsJson = await import("../../../actions.json/route");

const ACCOUNT = "7LprvF5Rn78Cdb9WsyfyGg9K6Vq3Q9366YJoip1iajVX";
let ip = 0;
const WALLETS = [
  ACCOUNT,
  "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T",
  "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin",
];

function post(query: string, body: unknown = { account: ACCOUNT }, headers: Record<string, string> = {}) {
  ip += 1; // a fresh client per request so the rate limit does not interfere
  return POST(
    new Request(`http://localhost:3003/api/actions/latch${query}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": `10.0.0.${ip}`, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

function expectActionHeaders(response: Response) {
  expect(response.headers.get("access-control-allow-origin")).toBe("*");
  expect(response.headers.get("access-control-allow-methods")).toBe("GET,POST,PUT,OPTIONS");
  expect(response.headers.get("access-control-allow-headers")).toContain("Content-Type");
  expect(response.headers.get("access-control-expose-headers")).toBe("X-Action-Version, X-Blockchain-Ids");
  expect(response.headers.get("x-action-version")).toBe("2.4");
  expect(response.headers.get("x-blockchain-ids")).toBe("solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp");
}

beforeEach(() => {
  limits.ip = new RateLimiter(120, 60_000);
  limits.wallet = new RateLimiter(10, 60_000);
  latchTransaction.mockReset();
  vi.unstubAllEnvs();
});

describe("GET and OPTIONS /api/actions/latch", () => {
  it("describes the action with 1, 5 and a custom amount", async () => {
    for (const handler of [GET, OPTIONS]) {
      const response = handler(new Request("http://localhost:3003/api/actions/latch"));
      expect(response.status).toBe(200);
      expectActionHeaders(response);
      const body = await response.json();
      expect(body).toMatchObject({ type: "action", title: "Latch", label: "Latch SOL" });
      expect(body.icon).toBe("http://localhost:3003/api/actions/latch/icon");
      expect(body.links.actions.map((a: { href: string }) => a.href)).toEqual([
        "/api/actions/latch?amount=1",
        "/api/actions/latch?amount=5",
        "/api/actions/latch?amount={amount}",
      ]);
      expect(body.links.actions[2].parameters[0]).toMatchObject({ name: "amount", required: true });
      expect(JSON.stringify(body)).not.toMatch(/short|perp|margin|funding|leverage/i);
    }
  });

  it("uses the configured public URL for the icon", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://latch.example");
    const body = await GET(new Request("http://localhost:3003/api/actions/latch")).json();
    expect(body.icon).toBe("https://latch.example/api/actions/latch/icon");
  });
});

describe("POST /api/actions/latch", () => {
  it("returns the transaction and the worst case locked value", async () => {
    latchTransaction.mockResolvedValue({
      step: "sign",
      preview: { quote: { depositLamports: 5_000_000_000n, lockedValueMicroUsd: 739_512_345n } },
      transaction: "AQID",
      lastValidBlockHeight: 1n,
    });
    const response = await post("?amount=5");
    expect(response.status).toBe(200);
    expectActionHeaders(response);
    expect(latchTransaction).toHaveBeenCalledWith(ACCOUNT, 5_000_000_000n);
    expect(await response.json()).toEqual({
      type: "transaction",
      transaction: "AQID",
      message: "Latch 5 SOL. Worst case, this locks in $739.51 of value. Unlatch any time in the Latch app.",
    });
  });

  it("accepts fractional amounts", async () => {
    latchTransaction.mockResolvedValue({
      step: "sign",
      preview: { quote: { depositLamports: 2_500_000_000n, lockedValueMicroUsd: 1n } },
      transaction: "AQID",
    });
    await post("?amount=2.5");
    expect(latchTransaction).toHaveBeenCalledWith(ACCOUNT, 2_500_000_000n);
  });

  it("states the smaller amount when Latch can take less than asked", async () => {
    latchTransaction.mockResolvedValue({
      step: "sign",
      preview: { quote: { depositLamports: 2_000_000_000n, lockedValueMicroUsd: 296_000_000n } },
      transaction: "AQID",
    });
    const { message } = await (await post("?amount=5")).json();
    expect(message).toBe(
      "Latch 2 SOL. Worst case, this locks in $296.00 of value. That is the most Latch can take right now, not the 5 SOL you asked for. Unlatch any time in the Latch app.",
    );
  });

  it("asks a new wallet to set up in the app first", async () => {
    latchTransaction.mockResolvedValue({ step: "onboard" });
    const response = await post("?amount=1");
    expect(response.status).toBe(422);
    expectActionHeaders(response);
    expect((await response.json()).message).toMatch(/Open http:\/\/localhost:3003 once to set up/);
  });

  it("rejects bad amounts and accounts before calling the service", async () => {
    for (const query of ["", "?amount=", "?amount=0", "?amount=-1", "?amount=abc", "?amount=1e3", "?amount=1.0000000001"]) {
      const response = await post(query);
      expect(response.status).toBe(400);
      expectActionHeaders(response);
      expect((await response.json()).message).toBeTruthy();
    }
    for (const body of [{}, { account: "nope" }, { account: 5 }, "not json"]) {
      const response = await post("?amount=1", body);
      expect(response.status).toBe(400);
      expect((await response.json()).message).toBeTruthy();
    }
    expect(latchTransaction).not.toHaveBeenCalled();
  });

  it("passes user errors through and hides unexpected ones", async () => {
    latchTransaction.mockRejectedValueOnce(new UserError("Not enough SOL in your wallet.", 422));
    const known = await post("?amount=1");
    expect(known.status).toBe(422);
    expect(await known.json()).toEqual({ message: "Not enough SOL in your wallet." });

    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    latchTransaction.mockRejectedValueOnce(new Error("rpc exploded with secrets"));
    const unknown = await post("?amount=1");
    expect(unknown.status).toBe(502);
    expect((await unknown.json()).message).not.toMatch(/secrets/);
  });

  it("refuses restricted regions", async () => {
    const response = await post("?amount=1", { account: ACCOUNT }, { "x-vercel-ip-country": "US" });
    expect(response.status).toBe(451);
    expect(latchTransaction).not.toHaveBeenCalled();
  });

  it("rate limits one wallet even across many IPs", async () => {
    latchTransaction.mockResolvedValue({ step: "onboard" });
    const statuses = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await post("?amount=1")).status);
    expect(statuses.slice(0, 10).every((s) => s === 422)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it("rate limits one IP across wallets", async () => {
    latchTransaction.mockResolvedValue({ step: "onboard" });
    const request = (account: string) =>
      POST(
        new Request("http://localhost:3003/api/actions/latch?amount=1", {
          method: "POST",
          headers: { "x-real-ip": "192.168.9.9" },
          body: JSON.stringify({ account }),
        }),
      );
    // A small IP limit keeps the test short; production allows 120 a minute.
    limits.ip = new RateLimiter(3, 60_000);
    const statuses = [];
    for (const account of [...WALLETS, ACCOUNT]) statuses.push((await request(account)).status);
    expect(statuses).toEqual([422, 422, 422, 429]);
  });
});

describe("GET /actions.json", () => {
  it("maps the front page and the app to the action with CORS headers", async () => {
    for (const handler of [actionsJson.GET, actionsJson.OPTIONS]) {
      const response = handler();
      expectActionHeaders(response);
      expect(await response.json()).toEqual({
        rules: [
          { pathPattern: "/", apiPath: "/api/actions/latch" },
          { pathPattern: "/app", apiPath: "/api/actions/latch" },
          { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
        ],
      });
    }
  });
});
