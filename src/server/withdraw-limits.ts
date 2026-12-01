import { RateLimiter } from "./rate-limit";

// Each check reads the chain three times. Generous for a person reviewing a send, tight for scripts.
export const withdrawByIp = new RateLimiter(30, 60_000);
