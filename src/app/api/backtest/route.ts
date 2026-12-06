import { connection } from "next/server";
import { parseBacktestLamports, shieldBacktest } from "@/server/backtest-service";
import { handleError, json } from "@/server/http";
import { clientIp, enforce, RateLimiter } from "@/server/rate-limit";

const byIp = new RateLimiter(60, 60_000);

export async function GET(request: Request) {
  await connection();
  try {
    enforce(byIp, `ip:${clientIp(request)}`);
    const lamports = parseBacktestLamports(new URL(request.url).searchParams.get("amount"));
    return json(await shieldBacktest(lamports));
  } catch (error) {
    return handleError(error);
  }
}
