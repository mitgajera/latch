"use client";

import { useSend } from "./use-send";
import { useWallet } from "./wallet";
import { buildUnlatch } from "@/lib/client/unlatch";

// Brings SOL left in the user's own Phoenix account back to their wallet, settling any fees first.
// One approval in the wallet; shared by Home's notice and Profile's funds card.
export function BringBack({ settling, onChanged }: { settling: boolean; onChanged: () => void }) {
  const wallet = useWallet();
  const send = useSend(onChanged);

  const bringBack = () => {
    const authority = wallet.address;
    if (!authority) return;
    void send.run((setLabel) => buildUnlatch(authority, wallet.signMessage, "There is nothing left to bring back.", setLabel));
  };

  return (
    <>
      {wallet.canSign && send.state.status !== "done" && (
        <button
          type="button"
          onClick={bringBack}
          disabled={send.locked}
          className="press shrink-0 rounded-full bg-sky-ink px-3.5 py-1.5 font-semibold text-paper disabled:opacity-60"
        >
          {send.state.status === "working" ? send.state.label : settling ? "Finish and bring it back" : "Bring it back"}
        </button>
      )}
      {send.state.status === "done" && (
        <span>
          On its way back to your wallet.{" "}
          <a
            href={`https://solscan.io/tx/${send.state.signature}`}
            target="_blank"
            rel="noreferrer"
            className="font-semibold underline underline-offset-2"
          >
            View on Solscan
          </a>
        </span>
      )}
      {send.state.status === "stopped" && <span className="text-amber-ink">{send.state.message}</span>}
    </>
  );
}
