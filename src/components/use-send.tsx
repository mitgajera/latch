"use client";

import { useCallback, useState } from "react";

// After a send the wallet signed but could not confirm, the action stays locked this long while the
// account is read again, so the same thing cannot be sent twice by a retry.
const SIGNED_HOLD_MS = 30_000;
import { useWallet } from "./wallet";
import { ApiError } from "@/lib/client/api";
import { TransactionFailed } from "@/lib/client/confirm";

export type SendState =
  | { status: "idle" }
  | { status: "working"; label: string }
  | { status: "done"; signature: string }
  // `signed`: it failed after the wallet signed, so it may still have landed on chain.
  | { status: "stopped"; message: string; signed?: boolean };

// A build step returns the base64 transaction to sign, or a sentence explaining why there is nothing to sign.
// With `submit`, the wallet only signs and `submit` hands the signed transaction to the server, which gets
// it co-signed and broadcast; it returns the signature.
// `setLabel` lets a build step say what it is waiting on, for example a sign-in in the wallet.
// `note`: said before any failure once signing starts, for a build that already sent something earlier.
// `walletPrompt`: show the wallet's own approval window even on a Latch wallet (sending SOL away).
export type Build = (setLabel: (label: string) => void) => Promise<
  | { transaction: string; submit?: (signedTransaction: string) => Promise<string>; note?: string; walletPrompt?: boolean }
  | { reason: string }
>;

// Wallet Standard and injected wallets report a user rejection as code 4001; Privy's own modal
// reports the user leaving it. Anything else after signing may still have landed on chain.
export function isUserRejection(error: unknown): boolean {
  if (typeof error === "object" && error !== null && "code" in error && error.code === 4001) return true;
  const text = error instanceof Error ? error.message : String(error);
  return /user rejected|rejected the request|user denied|user exited|user cancel/i.test(text);
}

function describe(error: unknown, signing: boolean): string {
  if (error instanceof ApiError) return error.message;
  if (!signing) return "Could not prepare that. Nothing was sent. Try again.";
  if (isUserRejection(error)) return "You cancelled. Nothing was sent.";
  if (error instanceof TransactionFailed) return "That did not go through on chain, so nothing changed. You can try again.";
  return "Still confirming. If it went through, this page updates in a few seconds; you can try again in 30 seconds if it did not.";
}

export function useSend(onDone: () => void) {
  const wallet = useWallet();
  const [state, setState] = useState<SendState>({ status: "idle" });
  const [holding, setHolding] = useState(false);

  const run = useCallback(
    async (build: Build) => {
      setState({ status: "working", label: "Preparing" });
      let signing = false;
      let note: string | undefined;
      try {
        const built = await build((label) => setState({ status: "working", label }));
        if ("reason" in built) {
          setState({ status: "stopped", message: built.reason });
          return;
        }
        // Without a wallet that can sign, nothing gets signed; say so rather than "may have gone through".
        if (!wallet.canSign) {
          setState({ status: "stopped", message: "Sign in to continue. Nothing was sent." });
          return;
        }
        note = built.note;
        setState({ status: "working", label: "Confirm in your wallet" });
        signing = true;
        const signature = built.submit
          ? await built.submit(await wallet.signOnly(built.transaction, { walletPrompt: built.walletPrompt }))
          : await wallet.signAndSend(built.transaction, { walletPrompt: built.walletPrompt });
        setState({ status: "done", signature });
        onDone();
      } catch (error) {
        const signed = signing && !isUserRejection(error) && !(error instanceof TransactionFailed);
        const message = describe(error, signing);
        setState({ status: "stopped", message: note ? `${note} ${message}` : message, signed });
        // A wallet can time out waiting for confirmation after the transaction landed, so read the
        // account again shortly; the screen then shows what actually happened.
        if (signed) {
          setHolding(true);
          for (const delay of [5_000, 15_000]) setTimeout(onDone, delay);
          setTimeout(() => setHolding(false), SIGNED_HOLD_MS);
        }
      }
    },
    [wallet, onDone],
  );

  const reset = useCallback(() => setState({ status: "idle" }), []);
  // After a confirmed send the account read can lag, so the action stays locked until the caller
  // resets it or the screen moves on; otherwise a second click could send the same thing again.
  const locked = state.status === "working" || state.status === "done" || holding;
  return { state, run, reset, busy: state.status === "working", locked };
}

export function SendNote({ state, done }: { state: SendState; done: string }) {
  if (state.status === "idle" || state.status === "working") return null;
  if (state.status === "done") {
    return (
      <p role="status" className="mt-3 text-center text-sm text-forest">
        {done}{" "}
        <a
          href={`https://solscan.io/tx/${state.signature}`}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2"
        >
          View on Solscan
        </a>
      </p>
    );
  }
  return (
    <p role="alert" className="mt-3 text-center text-sm text-amber-ink">
      {state.message}
    </p>
  );
}
