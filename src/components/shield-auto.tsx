"use client";

import { useCallback, useEffect, useState } from "react";
import { useWallet } from "./wallet";
import { AutopilotCard } from "./autopilot-card";
import { GLYPHS, Glyph } from "./kit";
import { sol, solToLamports } from "@/lib/client/format";

interface ShieldEvent {
  id: string;
  title: string;
  at: number;
}

interface ShieldJson {
  id: string;
  eventTitle: string;
  eventAt: number;
  lamports: string;
  lockAt: number;
  unlockAt: number;
  status: "scheduled" | "locking" | "locked" | "unlocking" | "done" | "failed" | "cancelled";
  lockSignature: string | null;
  unlockSignature: string | null;
  error: string | null;
}

interface Overview {
  embedded: boolean;
  signerReady: boolean;
  events: ShieldEvent[];
  unlockAfterHours: number[];
  shields: ShieldJson[];
}

const ACTIVE = new Set(["scheduled", "locking", "locked", "unlocking"]);
const timeFormat = new Intl.DateTimeFormat("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });

async function call<T>(path: string, token: string, body: Record<string, unknown>): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data;
}

function statusLine(s: ShieldJson): string {
  switch (s.status) {
    case "scheduled":
      return `Latches ${timeFormat.format(s.lockAt)}, unlatches ${timeFormat.format(s.unlockAt)}.`;
    case "locking":
      return "Latching now.";
    case "locked":
      return `Latched for ${s.eventTitle}. Unlatches ${timeFormat.format(s.unlockAt)}.`;
    case "unlocking":
      return "Unlatching now.";
    case "done":
      return s.error ?? "Done. Your SOL went through the moment latched and came back.";
    case "failed":
      return s.error ?? "The shield stopped. Nothing else will happen.";
    case "cancelled":
      return "Cancelled. Nothing happened.";
  }
}

function TxLink({ signature, label }: { signature: string | null; label: string }) {
  if (!signature) return null;
  return (
    <a
      href={`https://solscan.io/tx/${signature}`}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink"
    >
      {label}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export function AutoShield() {
  const wallet = useWallet();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [eventId, setEventId] = useState("");
  const [amount, setAmount] = useState("0.1");
  const [hours, setHours] = useState(2);

  const load = useCallback(async () => {
    if (!wallet.address) return;
    const token = await wallet.accessToken();
    if (!token) return;
    try {
      setOverview(await call<Overview>("/api/shield", token, { authority: wallet.address }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load Event Shield.");
    }
  }, [wallet]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  const act = async (label: string, work: (token: string) => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      const token = await wallet.accessToken();
      if (!token) throw new Error("Sign in again to use Event Shield.");
      await work(token);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  if (!wallet.address || !overview) return null;

  const active = overview.shields.find((s) => ACTIVE.has(s.status));
  const last = overview.shields.find((s) => !ACTIVE.has(s.status));
  const selected = eventId || overview.events[0]?.id || "";
  const lamports = solToLamports(amount);

  const turnOn = () =>
    act("Turning on", async (token) => {
      const { signerId, policyId } = await call<{ signerId: string; policyId: string }>("/api/shield/signer", token, { authority: wallet.address });
      await wallet.addShieldSigner(signerId, policyId);
    });
  const schedule = () =>
    act("Scheduling", async (token) => {
      if (!lamports) throw new Error("Enter how much SOL to shield.");
      await call("/api/shield", token, { authority: wallet.address, eventId: selected, lamports: lamports.toString(), unlockAfterHours: hours });
    });
  const cancel = (id: string) => act("Cancelling", (token) => call("/api/shield/cancel", token, { authority: wallet.address, id }).then(() => undefined));

  return (
    <section aria-labelledby="auto-shield-title" className="py-3.5">
      <div className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-3">
        <span className="grid size-9 place-items-center rounded-xl bg-forest text-mint">
          <Glyph>{GLYPHS.calendar}</Glyph>
        </span>
        <div className="grid min-w-0 gap-px">
          <h3 id="auto-shield-title" className="font-display text-[16.5px] leading-[1.2] font-medium tracking-[-0.01em]">
            Event Shield
          </h3>
          <p className="text-[12.5px] text-muted">Latch before Fed and CPI, let go after</p>
        </div>
      </div>
      <div className="pt-3 text-[13.5px] text-ink-2 md:pl-12">
      <p className="max-w-[460px] text-[13.5px] leading-relaxed text-ink-2">
        Latch locks your SOL&apos;s dollar value 30 minutes before the moment and unlatches after, even while you sleep.
      </p>

      {!overview.embedded && !overview.signerReady ? (
        <AutopilotCard onChange={() => void load()} />
      ) : active ? (
        <div className="mt-4 rounded-[18px] bg-mint px-4 py-3.5 text-mint-ink">
          <p className="text-[15px] font-medium">
            {sol(active.lamports, 3)} SOL shielded for {active.eventTitle}
          </p>
          <p className="mt-1 text-sm">{statusLine(active)}</p>
          <p className="mt-1.5 flex gap-3 text-sm">
            <TxLink signature={active.lockSignature} label="Latch transaction" />
          </p>
          {active.status === "scheduled" && (
            <button
              type="button"
              onClick={() => cancel(active.id)}
              disabled={busy !== null}
              className="mt-3 text-sm font-medium underline underline-offset-2 disabled:opacity-50"
            >
              {busy === "Cancelling" ? "Cancelling" : "Cancel shield"}
            </button>
          )}
        </div>
      ) : !overview.signerReady ? (
        <div className="mt-4">
          <p className="text-sm leading-relaxed text-muted">
            Turning it on lets Latch sign only Latch steps for this wallet, nothing else. You can turn it off here any time.
          </p>
          <button
            type="button"
            onClick={turnOn}
            disabled={busy !== null}
            className="mt-3 press h-[50px] rounded-full bg-forest px-[22px] text-[15.5px] font-semibold text-mint shadow-held hover:bg-forest-hover disabled:opacity-50 disabled:shadow-none"
          >
            {busy ?? "Turn on Event Shield"}
          </button>
        </div>
      ) : overview.events.length === 0 ? (
        <p className="mt-4 text-sm text-muted">No moment in the next seven days to shield. Check back soon.</p>
      ) : (
        <form
          className="mt-4 grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void schedule();
          }}
        >
          <label className="grid gap-1 text-sm">
            <span className="text-muted">Moment</span>
            <select value={selected} onChange={(e) => setEventId(e.target.value)} className="h-[46px] rounded-[14px] border border-line bg-card px-3.5 text-ink outline-none transition-[border-color,background-color,box-shadow] duration-200 focus:border-forest focus:bg-paper focus:shadow-[0_0_0_4px_rgba(15,61,48,.08)]">
              {overview.events.map((event) => (
                <option key={event.id} value={event.id}>
                  {event.title}, {timeFormat.format(event.at)}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm">
              <span className="text-muted">SOL to shield</span>
              <input
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="tabular h-[46px] rounded-[14px] border border-line bg-card px-3.5 text-ink outline-none transition-[border-color,background-color,box-shadow] duration-200 focus:border-forest focus:bg-paper focus:shadow-[0_0_0_4px_rgba(15,61,48,.08)]"
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-muted">Unlatch after</span>
              <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className="h-[46px] rounded-[14px] border border-line bg-card px-3.5 text-ink outline-none transition-[border-color,background-color,box-shadow] duration-200 focus:border-forest focus:bg-paper focus:shadow-[0_0_0_4px_rgba(15,61,48,.08)]">
                {overview.unlockAfterHours.map((h) => (
                  <option key={h} value={h}>
                    {h} hours
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button type="submit" disabled={busy !== null || !lamports} className="press h-[50px] rounded-full bg-forest px-[22px] text-[15.5px] font-semibold text-mint shadow-held hover:bg-forest-hover disabled:opacity-50 disabled:shadow-none">
            {busy ?? "Shield my SOL"}
          </button>
        </form>
      )}

      {!overview.embedded && overview.signerReady && <AutopilotCard onChange={() => void load()} />}
      {overview.embedded && overview.signerReady && !active && (
        <button
          type="button"
          onClick={() => act("Turning off", () => wallet.removeShieldSigners())}
          disabled={busy !== null}
          className="mt-3 text-sm text-muted underline underline-offset-2 disabled:opacity-50"
        >
          {busy === "Turning off" ? "Turning off" : "Turn off Event Shield"}
        </button>
      )}
      {!active && last && (
        <p className="mt-4 text-sm text-muted">
          Last shield, {last.eventTitle}: {statusLine(last)}{" "}
          <TxLink signature={last.unlockSignature || last.lockSignature} label="See transaction" />
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-amber-ink">
          {error}
        </p>
      )}
      </div>
    </section>
  );
}
