"use client";

import { useCallback, useState } from "react";
import { useWallet } from "./wallet";
import { ApiError } from "@/lib/client/api";

export type SendState =
  | { status: "idle" }
  | { status: "working"; label: string }
  | { status: "done"; signature: string }
  | { status: "stopped"; message: string };

// A build step returns the base64 transaction to sign, or a sentence explaining why there is nothing to sign.
export type Build = () => Promise<{ transaction: string } | { reason: string }>;

function describe(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (/reject|denied|cancel|closed/i.test(text)) return "You cancelled. Nothing was sent.";
  if (error instanceof ApiError) return error.message;
  return "We could not confirm that went through. Check your wallet's activity before trying again.";
}

export function useSend(onDone: () => void) {
  const wallet = useWallet();
  const [state, setState] = useState<SendState>({ status: "idle" });

  const run = useCallback(
    async (build: Build) => {
      setState({ status: "working", label: "Preparing" });
      try {
        const built = await build();
        if ("reason" in built) {
          setState({ status: "stopped", message: built.reason });
          return;
        }
        setState({ status: "working", label: "Confirm in your wallet" });
        const signature = await wallet.signAndSend(built.transaction);
        setState({ status: "done", signature });
        onDone();
      } catch (error) {
        setState({ status: "stopped", message: describe(error) });
      }
    },
    [wallet, onDone],
  );

  const reset = useCallback(() => setState({ status: "idle" }), []);
  return { state, run, reset, busy: state.status === "working" };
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
