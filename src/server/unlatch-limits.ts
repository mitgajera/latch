import { RateLimiter } from "./rate-limit";

// Unlatching is a few requests per person. Requests that carry a Phoenix sign-in reach Phoenix's login,
// so they are also limited per wallet, which keeps anyone from spending a wallet's sign-in attempts.
export const unlatchByIp = new RateLimiter(30, 60_000);
export const phoenixSignInByWallet = new RateLimiter(6, 60_000);
