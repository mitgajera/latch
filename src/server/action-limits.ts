import { RateLimiter } from "./rate-limit";

// The Blink endpoint is open to any client and each POST costs Phoenix and RPC calls. Blink
// clients may relay through a shared proxy, so the IP limit is loose and each wallet is limited too.
export const actionsByIp = new RateLimiter(120, 60_000);
export const actionsByWallet = new RateLimiter(10, 60_000);
