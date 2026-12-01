import { isPhoenixSignInMessage } from "@/lib/phoenix/sign-in";
import { api, type UnlatchTransaction } from "./api";

export type UnlatchBuild = { transaction: string } | { reason: string };

const SIGN_IN_REFUSED = "Phoenix asked for a sign-in we could not check, so nothing was signed. Your SOL stays safe in your Phoenix account.";

// Builds whatever unlatching needs next. When Phoenix wants the wallet signed in first (to settle a
// leftover fee), the wallet signs Phoenix's own login message, checked here first, and the build is asked
// for again with that signature. No transaction is signed for the sign-in.
export async function buildUnlatch(
  authority: string,
  signMessage: (text: string) => Promise<string>,
  nothingLeft: string,
  onStatus?: (label: string) => void,
): Promise<UnlatchBuild> {
  let built: UnlatchTransaction = await api.unlatchTransaction(authority);
  if (built.step === "login-needed") {
    const challenge = built.challenge;
    if (!challenge) return { reason: "Phoenix could not start its sign-in right now. Your SOL is safe. Try again in a minute." };
    if (!isPhoenixSignInMessage(challenge, authority)) return { reason: SIGN_IN_REFUSED };
    let signature: string;
    onStatus?.("Sign in to Phoenix in your wallet");
    try {
      signature = await signMessage(challenge.message);
    } catch {
      return { reason: "The Phoenix sign-in was not completed, so nothing was sent. Your SOL stays safe in your Phoenix account." };
    }
    built = await api.unlatchTransaction(authority, { nonceId: challenge.nonceId, signature });
  }
  if (built.step === "sign") return { transaction: built.transaction };
  if (built.step === "settle") return { reason: "The last fee is still settling. Try again in a moment." };
  // Phoenix still wants a sign-in after the wallet signed its login: no transaction was signed.
  if (built.step === "login-needed") return { reason: "Phoenix did not accept the sign-in. Nothing was sent. Please try again." };
  return { reason: nothingLeft };
}
