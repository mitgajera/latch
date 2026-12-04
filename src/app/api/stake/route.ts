import { handleError, json, readBody, requireAddress } from "@/server/http";
import { clientIp, enforce } from "@/server/rate-limit";
import { stakeSummaryByIp } from "@/server/stake-limits";
import { stakingSummary } from "@/server/staking-service";

export async function POST(request: Request) {
  try {
    enforce(stakeSummaryByIp, `ip:${clientIp(request)}`);
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority");
    return json(await stakingSummary(authority));
  } catch (error) {
    return handleError(error);
  }
}
