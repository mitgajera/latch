import { connection } from "next/server";
import { handleError, json } from "@/server/http";
import { priceHistory } from "@/server/latch-service";

export async function GET() {
  await connection();
  try {
    return json(await priceHistory());
  } catch (error) {
    return handleError(error);
  }
}
