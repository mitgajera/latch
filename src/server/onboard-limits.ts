import { RateLimiter } from "./rate-limit";

// Setup is needed once per wallet, so these are generous for real users and tight for scripts.
export const onboardByIp = new RateLimiter(20, 60_000);
export const onboardByWallet = new RateLimiter(6, 60_000);
