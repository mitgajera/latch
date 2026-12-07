"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { useWallet } from "./wallet";
import { GLYPHS, Glyph, SlidingPill, Switch, panel, useSlidingPill } from "./kit";
import { sol, solToLamports, usd } from "@/lib/client/format";
import { EARN_CHOICES, EARN_FLOOR_PERCENT } from "@/lib/latch/triggers";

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
      className="press h-9 rounded-full bg-card px-3 text-[13px] font-semibold text-muted transition-[background-color,color,box-shadow] duration-250 hover:text-ink aria-pressed:bg-paper aria-pressed:text-ink aria-pressed:shadow-[0_0_0_2px_var(--color-ink)]"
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
// The signed-in wallet's triggers, refreshed every minute, and a runner for one change at a time.
function useTriggers() {
  const wallet = useWallet();
  const [overview, setOverview] = useState<Overview | null>(null);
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

  return { wallet, overview, busy, error, act };
}

export function AutoTrigger() {
  const { wallet, overview, busy, error, act } = useTriggers();
  const [kind, setKind] = useState<Kind>("odds");
  const kindGroup = useSlidingPill<HTMLDivElement>(kind);
  const [drop, setDrop] = useState(5);
  const [threshold, setThreshold] = useState(40);
  const [earnAt, setEarnAt] = useState(10);
  const [hours, setHours] = useState(24);
  const [amount, setAmount] = useState("0.05");

  if (!wallet.address || !overview || (!overview.embedded && !overview.signerReady)) return null;

  const active = overview.triggers.find((t) => ACTIVE.has(t.status));
  const last = overview.triggers.find((t) => !ACTIVE.has(t.status));
  const level = overview.levels.find((l) => l.dropPercent === drop);
  const lamports = solToLamports(amount);

  return (
    <section aria-labelledby="auto-trigger-title" className="py-3.5">
      <div className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-3">
        <span className="grid size-9 place-items-center rounded-xl bg-forest text-mint">
          <Glyph>{GLYPHS.odds}</Glyph>
        </span>
        <div className="grid min-w-0 gap-px">
          <h3 id="auto-trigger-title" className="font-display text-[16.5px] leading-[1.2] font-medium tracking-[-0.01em]">
            Odds Shield and Price Shield
          </h3>
          <p className="text-[12.5px] text-muted">Latch when the odds of a big drop run high, or SOL falls to your price</p>
        </div>
      </div>
      <div className="pt-3 md:pl-12">
      <p className="max-w-[460px] text-[13.5px] leading-relaxed text-ink-2">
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
          <div ref={kindGroup} role="group" aria-label="Trigger" className="relative isolate flex rounded-full bg-card p-[3px]">
            <SlidingPill />
            {(["odds", "price", "earn"] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
                className="h-9 min-w-0 flex-1 rounded-full px-1.5 text-[13px] leading-tight sm:text-[14px] font-semibold text-muted transition-colors duration-250 hover:text-ink aria-pressed:text-ink"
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
                className="tabular h-[46px] rounded-[14px] border border-line bg-card px-3.5 text-ink outline-none transition-[border-color,background-color,box-shadow] duration-200 focus:border-forest focus:bg-paper focus:shadow-[0_0_0_4px_rgba(15,61,48,.08)]"
              />
            </label>
            {kind !== "earn" && (
            <label className="grid gap-1 text-sm">
              <span className="text-muted">Stay latched at most</span>
              <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className="h-[46px] rounded-[14px] border border-line bg-card px-3.5 text-ink outline-none transition-[border-color,background-color,box-shadow] duration-200 focus:border-forest focus:bg-paper focus:shadow-[0_0_0_4px_rgba(15,61,48,.08)]">
                {overview.maxHoursChoices.map((h) => (
                  <option key={h} value={h}>
                    {h} hours
                  </option>
                ))}
              </select>
            </label>
            )}
          </div>

          <button type="submit" disabled={busy || !lamports} className="press h-[50px] rounded-full bg-forest px-[22px] text-[15.5px] font-semibold text-mint shadow-held hover:bg-forest-hover disabled:opacity-50 disabled:shadow-none">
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
      </div>
    </section>
  );
}

// The floor is fixed by Latch; it is drawn on a 0 to 8% scale so its place reads at a glance.
const FLOOR_SCALE = 8;

// A slider over a short list of allowed values: it moves stop to stop, never between them.
function StopSlider({
  label,
  stops,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  stops: readonly number[];
  value: number;
  onChange?: (next: number) => void;
  disabled?: boolean;
}) {
  const index = Math.max(0, stops.indexOf(value));
  const share = stops.length > 1 ? (index / (stops.length - 1)) * 100 : 100;
  return (
    <div>
      <p className="text-[13px] text-muted">{label}</p>
      <input
        type="range"
        min={0}
        max={Math.max(0, stops.length - 1)}
        step={1}
        value={index}
        disabled={disabled}
        onChange={(event) => onChange?.(stops[Number(event.target.value)])}
        aria-label={label}
        aria-valuetext={`${value}% a year`}
        className="latch-range w-full disabled:opacity-60"
        style={{ "--p": `${share}%` } as CSSProperties}
      />
      <div aria-hidden="true" className="tabular -mt-0.5 flex justify-between text-[11px] text-muted">
        {stops.map((stop) => (
          <span key={stop} className={stop === value ? "font-semibold text-ink" : ""}>
            {stop}%
          </span>
        ))}
      </div>
    </div>
  );
}

// Earn Autopilot on its own card: one switch, the rate that latches, and the floor that lets go.
export function EarnAutopilot() {
  const { wallet, overview, busy, error, act } = useTriggers();
  const choices = overview?.earnChoices ?? EARN_CHOICES;
  const floor = overview?.earnFloorPercent ?? EARN_FLOOR_PERCENT;
  const [earnAt, setEarnAt] = useState(10);
  const [amount, setAmount] = useState("0.05");
  const lamports = solToLamports(amount);

  const active = overview?.triggers.find((t) => ACTIVE.has(t.status)) ?? null;
  const earning = active?.kind === "earn" ? active : null;
  const ready = Boolean(wallet.address && overview && overview.signerReady);
  const at = earning?.thresholdPercent ?? earnAt;

  const toggle = (on: boolean) => {
    if (!wallet.address) return wallet.login();
    if (on) {
      void act((token) =>
        call("/api/trigger", token, {
          authority: wallet.address,
          kind: "earn",
          thresholdPercent: earnAt,
          lamports: lamports?.toString(),
        }),
      );
    } else if (earning?.status === "armed") {
      void act((token) => call("/api/trigger/cancel", token, { authority: wallet.address, id: earning.id }));
    }
  };

  let note: string;
  if (!wallet.address) note = "Sign in to turn it on.";
  else if (!overview) note = "Loading.";
  else if (!overview.signerReady) note = "Turn on Event Shield (or autopilot, for wallet apps) on Protect first, then this can latch for you.";
  else if (earning) note = describe(earning);
  else if (active) note = `${active.kind === "odds" ? "Odds Shield" : "Price Shield"} is on. Earn Autopilot can start once it ends.`;
  else if (overview.earningYearlyNow !== null) note = `Holding the price pays about ${overview.earningYearlyNow}% a year right now. Lets go after a week at most.`;
  else note = "Lets go on its own after a week at most.";

  const canToggle = !busy && (!wallet.address || (ready && (earning ? earning.status === "armed" : !active && Boolean(lamports))));

  return (
    <section aria-labelledby="earn-autopilot-title" className={`${panel} lift`}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="earn-autopilot-title" className="flex items-center gap-2 font-display text-[17px] leading-tight font-medium tracking-[-0.015em]">
          <Glyph className="size-5 text-forest">{GLYPHS.bolt}</Glyph>
          Earn Autopilot
        </h2>
        <Switch checked={Boolean(earning)} onChange={toggle} label="Earn Autopilot" disabled={!canToggle} />
      </div>
      <p className="mt-3 text-[15px] text-ink-2">
        Latch when it pays more than <b className="font-semibold text-ink">{at}%</b> a year, let go under{" "}
        <b className="font-semibold text-ink">{floor}%</b>.
      </p>
      <div className="mt-2 grid gap-2">
        <StopSlider label="Latch above" stops={choices} value={at} onChange={setEarnAt} disabled={Boolean(earning) || busy} />
        <div>
          <p className="text-[13px] text-muted">Let go under, set by Latch</p>
          <input
            type="range"
            min={0}
            max={FLOOR_SCALE}
            value={floor}
            disabled
            aria-label="Let go under"
            aria-valuetext={`${floor}% a year, set by Latch`}
            className="latch-range w-full opacity-60"
            style={{ "--p": `${(floor / FLOOR_SCALE) * 100}%` } as CSSProperties}
          />
          <div aria-hidden="true" className="tabular -mt-0.5 flex justify-between text-[11px] text-muted">
            <span>0%</span>
            <span>{FLOOR_SCALE}%</span>
          </div>
        </div>
      </div>
      {ready && !earning && !active && (
        <label className="mt-3 grid gap-1 text-sm">
          <span className="text-muted">SOL to earn with</span>
          <input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="tabular h-[46px] rounded-[14px] border border-line bg-card px-3.5 text-ink outline-none transition-[border-color,background-color,box-shadow] duration-200 focus:border-forest focus:bg-paper focus:shadow-[0_0_0_4px_rgba(15,61,48,.08)]"
          />
        </label>
      )}
      <p className="mt-3 text-[12.5px] text-muted">
        {note} {earning && <Tx signature={earning.lockSignature} label="Latch transaction" />}
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-amber-ink">
          {error}
        </p>
      )}
    </section>
  );
}
