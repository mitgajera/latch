import { RateLimiter } from "./rate-limit";

// The Blink endpoint is open to any client and each POST costs Phoenix and RPC calls.
export const actionsByIp = new RateLimiter(30, 60_000);
