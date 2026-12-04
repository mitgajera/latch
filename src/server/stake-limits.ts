import { RateLimiter } from "./rate-limit";

// Each swap asks Jupiter twice and simulates once. Generous for a person, tight for scripts.
export const stakeByIp = new RateLimiter(20, 60_000);
// The summary is read on every account refresh.
export const stakeSummaryByIp = new RateLimiter(60, 60_000);
