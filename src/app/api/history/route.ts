import { connection } from "next/server";
import { parseHistoryRange } from "@/lib/latch/history";
import { asUserError, handleError, json } from "@/server/http";
import { priceHistory } from "@/server/latch-service";

export async function GET(request: Request) {
  await connection();
  try {
    const range = asUserError(() => parseHistoryRange(new URL(request.url).searchParams.get("range")), 400);
    return json(await priceHistory(range));
  } catch (error) {
    return handleError(error);
  }
}
