"use client";

import { useCallback, useEffect, useState } from "react";
import { useWallet } from "./wallet";

interface GuardJson {
  embedded: boolean;
  signerReady: boolean;
  enabled: boolean;
  note: string | null;
  lastSignature: string | null;
  yearlyPercentNow: number | null;
  triggeredNow: boolean;
}

async function call<T>(token: string, body: Record<string, unknown>): Promise<T> {
  const response = await fetch("/api/guard", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data;
}

// A section of the latched view: unlatch for me if holding the price keeps costing instead of earning.
export function EarningsGuard() {
  const wallet = useWallet();
  const [guard, setGuard] = useState<GuardJson | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!wallet.address) return;
    const token = await wallet.accessToken();
    if (!token) return;
    try {
      setGuard(await call<GuardJson>(token, { authority: wallet.address }));
    } catch {
      setGuard(null);
    }
  }, [wallet]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  if (!guard || !guard.embedded) return null;

  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      const token = await wallet.accessToken();
      if (!token) throw new Error("Sign in again to change the guard.");
      await call(token, { authority: wallet.address, enabled: !guard.enabled });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const rate = guard.yearlyPercentNow;
  return (
    <section className="border-t border-line px-6 py-[22px]">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-[15px] font-medium text-muted">Earnings guard</h3>
          <p className="mt-1 max-w-[420px] text-sm leading-relaxed text-muted">
            If holding the price costs you instead of earning for six hours in a row, Latch unlatches for you.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={guard.enabled}
          aria-label="Earnings guard"
          onClick={toggle}
          disabled={busy || (!guard.signerReady && !guard.enabled)}
          className={`relative h-7 w-12 flex-none rounded-full transition-colors disabled:opacity-50 ${guard.enabled ? "bg-forest" : "bg-line"}`}
        >
          <span className={`absolute top-1 size-5 rounded-full bg-paper shadow transition-transform ${guard.enabled ? "translate-x-6" : "translate-x-1"}`} />
        </button>
      </div>
      {rate !== null && (
        <p className="tabular mt-2 text-sm">
          {rate >= 0 ? `Earning about ${rate.toFixed(1)}% a year right now.` : `Costing about ${(-rate).toFixed(1)}% a year right now.`}
        </p>
      )}
      {!guard.signerReady && !guard.enabled && (
        <p className="mt-2 text-sm text-muted">Turn on Event Shield on the Big moments page first, then the guard can unlatch for you.</p>
      )}
      {guard.note && (
        <p className="mt-2 text-sm text-muted">
          {guard.note}{" "}
          {guard.lastSignature && (
            <a
              href={`https://solscan.io/tx/${guard.lastSignature}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-ink underline decoration-line underline-offset-2"
            >
              See transaction<span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-amber-ink">
          {error}
        </p>
      )}
    </section>
  );
}
