import { connection } from "next/server";
import { handleError, json } from "@/server/http";
import { marketSummary } from "@/server/latch-service";

export async function GET() {
  await connection();
  try {
    return json(await marketSummary());
  } catch (error) {
    return handleError(error);
  }
}
