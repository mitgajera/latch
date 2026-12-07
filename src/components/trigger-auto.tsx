"use client";

import { useCallback, useEffect, useState } from "react";
import { useWallet } from "./wallet";
import { ShieldIcon } from "./icons";
import { sol, solToLamports, usd } from "@/lib/client/format";

type Kind = "odds" | "price" | "earn";

interface LevelJson {
  dropPercent: number;
  levelMicroUsd: string;
  strikeMicroUsd: string | null;
  belowPercent: number | null;
  url: string | null;
}

interface TriggerJson {
  id: string;
  kind: Kind;
  levelMicroUsd: string;
  thresholdPercent: number | null;
  lamports: string;
  maxHours: number;
  status: "armed" | "locking" | "locked" | "unlocking" | "done" | "failed" | "cancelled";
  lockSignature: string | null;
  unlockSignature: string | null;
  note: string | null;
}

interface Overview {
  embedded: boolean;
  signerReady: boolean;
  priceMicroUsd: string;
  levels: LevelJson[];
  oddsChoices: number[];
  earnChoices: number[];
  earnFloorPercent: number;
  earningYearlyNow: number | null;
  maxHoursChoices: number[];
  triggers: TriggerJson[];
}

const ACTIVE = new Set(["armed", "locking", "locked", "unlocking"]);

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

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className="press rounded-full bg-card px-3 py-1.5 text-[13px] font-semibold text-muted transition-colors duration-250 hover:text-ink aria-pressed:bg-forest aria-pressed:text-mint"
    >
      {children}
    </button>
  );
}

function Tx({ signature, label }: { signature: string | null; label: string }) {
  if (!signature) return null;
  return (
    <a
      href={`https://solscan.io/tx/${signature}`}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-ink underline decoration-line underline-offset-2"
    >
      {label}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function describe(t: TriggerJson): string {
  const level = usd(t.levelMicroUsd);
  const when =
    t.kind === "earn"
      ? `holding the price pays at least ${t.thresholdPercent}% a year`
      : t.kind === "odds"
        ? `traders' odds of SOL closing below ${level} reach ${t.thresholdPercent}%`
        : `SOL falls to ${level}`;
  switch (t.status) {
    case "armed":
      return `Watching. Latches ${sol(t.lamports, 3)} SOL if ${when}.`;
    case "locking":
      return t.kind === "earn" ? "It pays well now. Latching." : "The market turned. Latching now.";
    case "locked":
      return t.kind === "earn"
        ? "Latched and earning. Lets go when it pays 4% a year or less."
        : t.kind === "odds"
          ? `Latched. Lets go when the odds calm down, or after ${t.maxHours} hours at most.`
          : `Latched. Lets go after ${t.maxHours} hours.`;
    case "unlocking":
      return "Unlatching now.";
    default:
      return t.note ?? (t.status === "cancelled" ? "Cancelled. Nothing happened." : "Finished.");
  }
}

// Odds Shield, Price Shield and Earn Autopilot: latch on their own when the market turns or when holding
// the price pays well, under the Event Shield card.
export function AutoTrigger() {
  const wallet = useWallet();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [kind, setKind] = useState<Kind>("odds");
  const [drop, setDrop] = useState(5);
  const [threshold, setThreshold] = useState(40);
  const [earnAt, setEarnAt] = useState(10);
  const [hours, setHours] = useState(24);
  const [amount, setAmount] = useState("0.05");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!wallet.address) return;
    const token = await wallet.accessToken();
    if (!token) return;
    try {
      setOverview(await call<Overview>("/api/trigger", token, { authority: wallet.address }));
    } catch {
      setOverview(null);
    }
  }, [wallet]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  if (!wallet.address || !overview || (!overview.embedded && !overview.signerReady)) return null;

  const act = async (work: (token: string) => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const token = await wallet.accessToken();
      if (!token) throw new Error("Sign in again to continue.");
      await work(token);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const active = overview.triggers.find((t) => ACTIVE.has(t.status));
  const last = overview.triggers.find((t) => !ACTIVE.has(t.status));
  const level = overview.levels.find((l) => l.dropPercent === drop);
  const lamports = solToLamports(amount);

  return (
    <section aria-labelledby="auto-trigger-title" className="lift rounded-[20px] bg-paper p-[18px] shadow-panel md:p-[22px]">
      <div className="flex items-center gap-3">
        <span className="grid size-9 flex-none place-items-center rounded-xl bg-forest text-mint">
          <ShieldIcon className="size-[18px]" />
        </span>
        <h3 id="auto-trigger-title" className="font-display text-[19px] leading-tight font-medium tracking-[-0.015em]">
          Latch on its own
        </h3>
      </div>
      <p className="mt-2 max-w-[460px] text-sm leading-relaxed text-muted">
        Latch checks every five minutes. It locks your SOL&apos;s dollar value when the market turns, or while holding it pays well, and lets go on its own.
      </p>

      {active ? (
        <div className="mt-4 rounded-[18px] bg-mint px-4 py-3.5 text-mint-ink">
          <p className="text-[15px] font-medium">{active.kind === "odds" ? "Odds Shield" : active.kind === "earn" ? "Earn Autopilot" : "Price Shield"} is on</p>
          <p className="mt-1 text-sm">{describe(active)}</p>
          <p className="mt-1.5 text-sm">
            <Tx signature={active.lockSignature} label="Latch transaction" />
          </p>
          {active.status === "armed" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => act((token) => call("/api/trigger/cancel", token, { authority: wallet.address, id: active.id }))}
              className="mt-3 text-sm font-medium underline underline-offset-2 disabled:opacity-50"
            >
              Cancel
            </button>
          )}
        </div>
      ) : !overview.signerReady ? (
        <p className="mt-4 rounded-[14px] bg-card px-3.5 py-2.5 text-sm text-muted">Turn on Event Shield (or autopilot, for wallet apps) above first, then this can latch for you.</p>
      ) : (
        <form
          className="mt-4 grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void act((token) =>
              call("/api/trigger", token, {
                authority: wallet.address,
                kind,
                dropPercent: drop,
                thresholdPercent: kind === "odds" ? threshold : kind === "earn" ? earnAt : undefined,
                lamports: lamports?.toString(),
                maxHours: hours,
              }),
            );
          }}
        >
          <div role="group" aria-label="Trigger" className="flex rounded-full bg-card p-[3px]">
            {(["odds", "price", "earn"] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
                className="h-9 min-w-0 flex-1 rounded-full px-1.5 text-[13px] leading-tight sm:text-[14px] font-semibold text-muted transition-[background-color,color,box-shadow] duration-300 ease-out-expo aria-pressed:bg-paper aria-pressed:text-ink aria-pressed:shadow-segment"
              >
                {k === "odds" ? "When the odds turn" : k === "price" ? "If SOL falls" : "When it pays well"}
              </button>
            ))}
          </div>

          {kind === "earn" ? (
            <div>
              <p className="tabular text-sm">
                {overview.earningYearlyNow === null ? (
                  "The current rate is not available right now."
                ) : (
                  <>
                    Holding the price pays about <span className="font-semibold">{overview.earningYearlyNow}% a year</span> right now.
                  </>
                )}
              </p>
              <p className="mt-3 text-sm text-muted">Latch when it pays at least</p>
              <div className="mt-2 flex gap-2">
                {overview.earnChoices.map((c) => (
                  <Pill key={c} on={earnAt === c} onClick={() => setEarnAt(c)}>
                    {c}% a year
                  </Pill>
                ))}
              </div>
              <p className="mt-2 text-sm text-muted">
                It lets go on its own when it pays {overview.earnFloorPercent}% a year or less, or after a week, and then ends. While it is on, Event Shield waits.
              </p>
            </div>
          ) : (
          <div>
            <p className="text-sm text-muted">{kind === "odds" ? "Watch SOL closing below" : "Latch if SOL falls to"}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {overview.levels.map((l) => (
                <Pill key={l.dropPercent} on={drop === l.dropPercent} onClick={() => setDrop(l.dropPercent)}>
                  {usd(l.levelMicroUsd, { cents: false })} (−{l.dropPercent}%)
                </Pill>
              ))}
            </div>
            {kind === "odds" && level && (
              <p className="tabular mt-2 text-sm">
                {level.belowPercent === null ? (
                  "Kalshi's odds for this level are not available right now."
                ) : (
                  <>
                    Kalshi traders put <span className="font-semibold">{level.belowPercent}%</span> on SOL closing below{" "}
                    {usd(level.strikeMicroUsd ?? level.levelMicroUsd, { cents: false })} today.
                  </>
                )}
              </p>
            )}
          </div>
          )}

          {kind === "odds" && (
            <div>
              <p className="text-sm text-muted">Latch when those odds reach</p>
              <div className="mt-2 flex gap-2">
                {overview.oddsChoices.map((c) => (
                  <Pill key={c} on={threshold === c} onClick={() => setThreshold(c)}>
                    {c}%
                  </Pill>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-sm">
              <span className="text-muted">{kind === "earn" ? "SOL to earn with" : "SOL to protect"}</span>
              <input
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="tabular h-11 rounded-[14px] border border-line bg-card px-3 text-ink outline-none transition-[border-color,background-color,box-shadow] duration-200 focus:border-forest focus:bg-paper focus:shadow-[0_0_0_4px_rgba(15,61,48,.08)]"
              />
            </label>
            {kind !== "earn" && (
            <label className="grid gap-1 text-sm">
              <span className="text-muted">Stay latched at most</span>
              <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className="h-11 rounded-[14px] border border-line bg-card px-3 text-ink outline-none transition-[border-color,background-color,box-shadow] duration-200 focus:border-forest focus:bg-paper focus:shadow-[0_0_0_4px_rgba(15,61,48,.08)]">
                {overview.maxHoursChoices.map((h) => (
                  <option key={h} value={h}>
                    {h} hours
                  </option>
                ))}
              </select>
            </label>
            )}
          </div>

          <button type="submit" disabled={busy || !lamports} className="press h-11 rounded-full bg-forest px-5 text-sm font-semibold text-mint shadow-held hover:bg-forest-hover disabled:opacity-50 disabled:shadow-none">
            {busy ? "Setting up" : kind === "odds" ? "Turn on Odds Shield" : kind === "earn" ? "Turn on Earn Autopilot" : "Turn on Price Shield"}
          </button>
        </form>
      )}

      {!active && last && (
        <p className="mt-4 text-sm text-muted">
          Last time: {describe(last)} <Tx signature={last.unlockSignature || last.lockSignature} label="See transaction" />
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-amber-ink">
          {error}
        </p>
      )}
    </section>
  );
}
