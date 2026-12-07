"use client";

import { useCallback, useEffect, useState } from "react";
import { useWallet } from "./wallet";
import { SendNote, useSend } from "./use-send";
import { sol, solToLamports } from "@/lib/client/format";

interface Status {
  keeper: string;
  phoenixReady: boolean;
  active: boolean;
  readyLamports: string;
}

async function call<T>(token: string, body: Record<string, unknown>): Promise<T> {
  const response = await fetch("/api/autopilot", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data;
}

type Built = { step: "ready" } | { step: "sign"; transaction: string };

// Autopilot for wallet apps (Phantom, Jupiter, Solflare): the owner keeps SOL in their own Phoenix
// account and lets Latch's automation key latch and unlatch it. Latch can never withdraw it.
export function AutopilotCard({ onChange }: { onChange: () => void }) {
  const wallet = useWallet();
  const [status, setStatus] = useState<Status | null>(null);
  const [amount, setAmount] = useState("0.1");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!wallet.address) return;
    const token = await wallet.accessToken();
    if (!token) return;
    try {
      setStatus(await call<Status>(token, { authority: wallet.address }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Autopilot is not available right now.");
    }
  }, [wallet]);

  const done = useCallback(() => {
    void load();
    onChange();
  }, [load, onChange]);
  const send = useSend(done);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  if (!wallet.address || !status) return error ? <p className="mt-4 text-sm text-muted">{error}</p> : null;

  const build = (body: Record<string, unknown>) => async () => {
    const token = await wallet.accessToken();
    if (!token) return { reason: "Sign in again to continue." };
    const built = await call<Built>(token, { authority: wallet.address, ...body });
    if (built.step === "ready") return { reason: "Already done." };
    return { transaction: built.transaction };
  };

  const lamports = solToLamports(amount);

  if (status.active) {
    return (
      <div className="mt-4 rounded-[18px] bg-mint px-4 py-3.5 text-mint-ink">
        <p className="text-[15px] font-medium">Autopilot is on</p>
        <p className="tabular mt-1 text-sm text-muted">
          {sol(status.readyLamports, 3)} SOL ready in your Phoenix account. Latch can latch and unlatch it for you, and can never withdraw it.
        </p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          <button
            type="button"
            disabled={send.locked}
            onClick={() => send.run(build({ action: "setup", lamports: lamports?.toString() ?? "0" }))}
            className="font-medium underline underline-offset-2 disabled:opacity-50"
          >
            Add {amount} SOL
          </button>
          <button
            type="button"
            disabled={send.locked}
            onClick={() => send.run(build({ action: "revoke" }))}
            className="text-muted underline underline-offset-2 disabled:opacity-50"
          >
            Turn off autopilot
          </button>
        </div>
        <SendNote state={send.state} done="Updated." />
      </div>
    );
  }

  return (
    <div className="mt-4 grid gap-3">
      <p className="text-sm leading-relaxed text-muted">
        Works with your own wallet app. Keep some SOL ready in your Phoenix account, and Latch can latch and unlatch it for you at the right moment. Only you can ever take it out, and you can turn autopilot off any time.
      </p>
      {!status.phoenixReady ? (
        <p className="rounded-[14px] bg-card px-3.5 py-2.5 text-sm text-muted">Latch once from the card above to set up your Phoenix account, then come back here.</p>
      ) : (
        <>
          <label className="grid gap-1 text-sm">
            <span className="text-muted">SOL to keep ready</span>
            <input
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="tabular h-[46px] rounded-[14px] border border-line bg-card px-3.5 text-ink outline-none transition-[border-color,background-color,box-shadow] duration-200 focus:border-forest focus:bg-paper focus:shadow-[0_0_0_4px_rgba(15,61,48,.08)]"
            />
          </label>
          <button
            type="button"
            disabled={send.locked || !lamports}
            onClick={() => send.run(build({ action: "setup", lamports: lamports?.toString() }))}
            className="press h-[50px] rounded-full bg-forest px-[22px] text-[15.5px] font-semibold text-mint shadow-held hover:bg-forest-hover disabled:opacity-50 disabled:shadow-none"
          >
            {send.busy ? "Confirm in your wallet" : "Turn on autopilot"}
          </button>
        </>
      )}
      <SendNote state={send.state} done="Autopilot is on." />
    </div>
  );
}
