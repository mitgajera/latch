import { connection } from "next/server";
import { handleError, json } from "@/server/http";
import { clientIp, enforce, RateLimiter } from "@/server/rate-limit";
import { venueRates } from "@/server/venues-service";

const byIp = new RateLimiter(60, 60_000);

export async function GET(request: Request) {
  await connection();
  try {
    enforce(byIp, `ip:${clientIp(request)}`);
    return json(await venueRates());
  } catch (error) {
    return handleError(error);
  }
}
