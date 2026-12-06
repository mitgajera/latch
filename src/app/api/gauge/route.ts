import { connection } from "next/server";
import { json, UserError } from "@/server/http";
import { solGauge } from "@/server/gauge-service";
import { clientIp, enforce, RateLimiter } from "@/server/rate-limit";

const byIp = new RateLimiter(60, 60_000);

// Answers { available: false } instead of an error whenever the gauge cannot be read, so the page
// simply hides it. Only a client over the rate limit gets a non-200 status.
export async function GET(request: Request) {
  await connection();
  try {
    enforce(byIp, `ip:${clientIp(request)}`);
    return json(await solGauge());
  } catch (error) {
    if (error instanceof UserError) return json({ available: false }, error.status);
    console.error(error);
    return json({ available: false });
  }
}
