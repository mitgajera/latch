import { connection } from "next/server";
import { json } from "@/server/http";
import { stakeYields } from "@/server/staking-service";

// Each staked token's yearly rate, for the picker before anyone signs in. Cached for an hour per token.
export async function GET() {
  await connection();
  return json({ tokens: await stakeYields() });
}
