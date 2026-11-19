import { connection } from "next/server";
import { json } from "@/server/http";
import { regionFromHeaders } from "@/server/region";

export async function GET(request: Request) {
  await connection();
  return json(regionFromHeaders(request.headers));
}
