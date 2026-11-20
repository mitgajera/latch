import { UserError } from "./http";

// In-memory sliding window. Per server instance only, so it is a speed bump for open routes that
// cost us Phoenix and RPC quota, not a hard guarantee.
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly maxKeys = 10_000,
  ) {}

  allow(key: string, now = Date.now()): boolean {
    const recent = (this.hits.get(key) ?? []).filter((at) => now - at < this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.delete(key);
    this.hits.set(key, recent);
    if (this.hits.size > this.maxKeys) this.hits.delete(this.hits.keys().next().value as string);
    return true;
  }
}

// Only the one header the hosting proxy sets, and overwrites from the client, is trusted; any other
// client-supplied header could be rotated to dodge the limit. Configure it per deployment.
export function trustedIpHeader(): string {
  return (process.env.LATCH_CLIENT_IP_HEADER || "x-real-ip").toLowerCase();
}

export function clientIp(request: Request, header = trustedIpHeader()): string {
  return request.headers.get(header)?.split(",")[0]?.trim() || "unknown";
}

export function enforce(limiter: RateLimiter, ...keys: string[]): void {
  for (const key of keys) {
    if (!limiter.allow(key)) throw new UserError("Too many requests. Wait a minute and try again.", 429);
  }
}
