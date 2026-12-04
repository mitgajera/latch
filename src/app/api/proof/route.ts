import { connection } from "next/server";
import { handleError, json } from "@/server/http";
import { liveProof, proofByIp } from "@/server/proof-service";
import { clientIp, enforce } from "@/server/rate-limit";

export async function GET(request: Request) {
  await connection();
  try {
    enforce(proofByIp, `ip:${clientIp(request)}`);
    return json(await liveProof());
  } catch (error) {
    return handleError(error);
  }
}
