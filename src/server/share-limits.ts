import { RateLimiter } from "./rate-limit";

// Drawing a card costs CPU. Real traffic is mostly cache hits, so this only slows scripts.
export const shareByIp = new RateLimiter(60, 60_000);
