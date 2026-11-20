import type { Authority } from "@ellipsis-labs/rise";
import { isSignature, type Signature } from "@solana/kit";
import { UserError, handleError, json, readBody, requireAddress } from "@/server/http";
import { clientIp, enforce } from "@/server/rate-limit";
import { activityByIp, activityPage } from "./service";

function optionalSignature(value: unknown): Signature | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || !isSignature(value)) throw new UserError("before must be a transaction signature");
  return value;
}

export async function POST(request: Request) {
  try {
    const body = await readBody(request);
    const authority = requireAddress(body.authority, "authority") as Authority;
    const before = optionalSignature(body.before);
    enforce(activityByIp, `ip:${clientIp(request)}`);
    return json(await activityPage(authority, before));
  } catch (error) {
    return handleError(error);
  }
}
