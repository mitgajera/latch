import { ConfigError, handleError, json, readBody, requireAddress, requireLamports, UserError } from "@/server/http";
import { clientIp, enforce } from "@/server/rate-limit";
import { stakeByIp } from "@/server/stake-limits";
import { stakeTransaction } from "@/server/staking-service";

export async function POST(request: Request) {
  try {
    enforce(stakeByIp, `ip:${clientIp(request)}`);
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority");
    if (body.direction !== "stake" && body.direction !== "unstake") throw new UserError("direction must be stake or unstake");
    // Lamports to stake, or JitoSOL atoms to unstake: both whole numbers, sent as strings.
    const amount = requireLamports(body.amount, "amount");
    return json(await stakeTransaction(body.direction, authority, amount));
  } catch (error) {
    if (error instanceof UserError || error instanceof ConfigError) return handleError(error);
    console.error(error);
    return json({ error: "Could not reach the Solana network. Nothing was sent. Please try again." }, 502);
  }
}
