import { isPhoenixSignInMessage } from "@/lib/phoenix/sign-in";
import { api, type PartialUnlatch, type UnlatchTransaction } from "./api";

// `withdrawLamports` is set for a partial unlatch: the SOL the built transaction sends back.
export type UnlatchBuild = { transaction: string; withdrawLamports?: string } | { reason: string };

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

// How far the SOL coming back may fall below what the review showed before the browser refuses to sign:
// the price can move between the review and the build.
export const PARTIAL_DRIFT_BPS = 200n;

// Builds an unlatch of part of the latch. A consistency check, not a decode of the transaction: it is
// passed on for signing only if the figures the server reports beside it match the reviewed share and
// the SOL back is no more than a little below what the user reviewed.
export async function buildPartialUnlatch(authority: string, reviewed: PartialUnlatch): Promise<UnlatchBuild> {
  const built = await api.partialUnlatchTransaction(authority, BigInt(reviewed.shareBps));
  if (built.step !== "sign" || !built.partial) return { reason: "This latch changed. Nothing was sent. Close this and look again." };
  const { partial } = built;
  const expected = BigInt(reviewed.withdrawLamports);
  if (partial.shareBps !== reviewed.shareBps || partial.closeLamports !== reviewed.closeLamports) {
    return { reason: "This latch changed. Nothing was sent. Close this and look again." };
  }
  if (BigInt(partial.withdrawLamports) * 10_000n < expected * (10_000n - PARTIAL_DRIFT_BPS)) {
    return { reason: "The price moved since you looked, so less SOL would come back. Nothing was sent. Look again and confirm." };
  }
  return { transaction: built.transaction, withdrawLamports: partial.withdrawLamports };
}
