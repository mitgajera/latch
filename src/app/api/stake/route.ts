import { ConfigError, handleError, json, readBody, requireAddress, UserError } from "@/server/http";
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
    if (error instanceof UserError || error instanceof ConfigError) return handleError(error);
    // Anything else here is a failed chain read (the wallet or a token's rate account), not Phoenix.
    console.error(error);
    return json({ error: "Could not reach the Solana network. Please try again." }, 502);
  }
}
