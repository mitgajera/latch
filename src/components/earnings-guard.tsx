"use client";

import { useCallback, useEffect, useState } from "react";
import { GLYPHS, Glyph, Switch } from "./kit";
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

// A Protect rule: unlatch for me if holding the price keeps costing instead of earning.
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
    <section className="lift rounded-[20px] bg-paper p-[18px] shadow-panel md:p-[22px]">
      <div className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3">
        <span
          className={`grid size-9 place-items-center rounded-xl transition-colors duration-300 ${guard.enabled ? "bg-forest text-mint" : "bg-card text-decor"}`}
        >
          <Glyph>{GLYPHS.guard}</Glyph>
        </span>
        <div className={`min-w-0 transition-opacity duration-300 ease-out-expo ${guard.enabled ? "" : "opacity-60"}`}>
          <h3 className="font-display text-[16.5px] leading-tight font-medium tracking-[-0.01em]">Earnings guard</h3>
          <p className="text-[12.5px] text-muted">Let go when being latched starts to cost you</p>
        </div>
        <Switch checked={guard.enabled} onChange={() => void toggle()} label="Earnings guard" disabled={busy || (!guard.signerReady && !guard.enabled)} />
      </div>
      <p className="mt-2.5 pl-12 text-[13.5px] leading-relaxed text-ink-2">
        If holding the price costs you instead of earning for six hours in a row, Latch unlatches for you.
      </p>
      {rate !== null && (
        <p className="tabular mt-2 pl-12 text-sm">
          {rate >= 0 ? `Earning about ${rate.toFixed(1)}% a year right now.` : `Costing about ${(-rate).toFixed(1)}% a year right now.`}
        </p>
      )}
      {!guard.signerReady && !guard.enabled && (
        <p className="mt-2 pl-12 text-sm text-muted">Turn on Event Shield above first, then the guard can unlatch for you.</p>
      )}
      {guard.note && (
        <p className="mt-2 pl-12 text-sm text-muted">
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
        <p role="alert" className="mt-2 pl-12 text-sm text-amber-ink">
          {error}
        </p>
      )}
    </section>
  );
}
