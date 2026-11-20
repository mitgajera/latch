import type { Authority } from "@ellipsis-labs/rise";
import { appOrigin, solLabel } from "@/lib/share";
import { solToLamports, usd } from "@/lib/client/format";
import { actionError, actionJson, handleActionError } from "@/server/actions";
import { actionsByIp, actionsByWallet } from "@/server/action-limits";
import { UserError, readBody, requireAddress, requireLamports } from "@/server/http";
import { latchTransaction } from "@/server/latch-service";
import { clientIp, enforce } from "@/server/rate-limit";
import { regionFromHeaders } from "@/server/region";

const ENDPOINT = "/api/actions/latch";

export function GET(request: Request) {
  const origin = appOrigin(request.url);
  return actionJson({
    type: "action",
    icon: `${origin}${ENDPOINT}/icon`,
    title: "Latch",
    description:
      "Lock the dollar value of your SOL. Your SOL stays in your own account, and you can unlatch any time from the Latch app.",
    label: "Latch SOL",
    links: {
      actions: [
        { type: "transaction", label: "Latch 1 SOL", href: `${ENDPOINT}?amount=1` },
        { type: "transaction", label: "Latch 5 SOL", href: `${ENDPOINT}?amount=5` },
        {
          type: "transaction",
          label: "Latch",
          href: `${ENDPOINT}?amount={amount}`,
          parameters: [
            {
              type: "number",
              name: "amount",
              label: "Amount of SOL",
              required: true,
              pattern: "^\\d{0,9}(\\.\\d{1,9})?$",
              patternDescription: "An amount of SOL, like 2.5",
            },
          ],
        },
      ],
    },
  });
}

export const OPTIONS = GET;

function requireSolAmount(value: string | null): bigint {
  const lamports = value === null ? null : solToLamports(value);
  if (lamports === null || lamports <= 0n) throw new UserError("Enter an amount of SOL, like 1 or 2.5.");
  return requireLamports(lamports.toString(), "amount");
}

export async function POST(request: Request) {
  try {
    if (regionFromHeaders(request.headers).restricted) {
      return actionError("Latch is not available in your region.", 451);
    }
    enforce(actionsByIp, `ip:${clientIp(request)}`);
    const lamports = requireSolAmount(new URL(request.url).searchParams.get("amount"));
    const body = await readBody(request);
    const authority = requireAddress(body.account, "account") as Authority;
    enforce(actionsByWallet, `wallet:${authority}`);

    const built = await latchTransaction(authority, lamports);
    if (built.step === "onboard") {
      return actionError(
        `This wallet has not set up Latch yet. Open ${appOrigin(request.url)} once to set up, then come back.`,
        422,
      );
    }
    // The service can take less than asked when Latch is near capacity, so state what it deposits.
    const { depositLamports, lockedValueMicroUsd } = built.preview.quote;
    const capped = depositLamports < lamports ? ` That is the most Latch can take right now, not the ${solLabel(lamports)} SOL you asked for.` : "";
    return actionJson({
      type: "transaction",
      transaction: built.transaction,
      message: `Latch ${solLabel(depositLamports)} SOL. Worst case, this locks in ${usd(lockedValueMicroUsd)} of value.${capped} Unlatch any time in the Latch app.`,
    });
  } catch (error) {
    return handleActionError(error);
  }
}
