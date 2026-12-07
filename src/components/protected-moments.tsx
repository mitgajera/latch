"use client";

import { useEffect, useState } from "react";
import { useWallet } from "./wallet";
import { ShieldIcon } from "./icons";
import { sol } from "@/lib/client/format";

interface MomentJson {
  kind: "event" | "odds" | "price" | "earn";
  title: string;
  startedAt: number;
  endedAt: number | null;
  lamports: string;
  movePercent: number | null;
  lockSignature: string | null;
  unlockSignature: string | null;
  note: string | null;
}

const when = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function headline(m: MomentJson): string {
  if (m.kind === "event") return m.endedAt ? `Shielded through ${m.title}` : `Shielding through ${m.title}`;
  if (m.kind === "earn") return m.endedAt ? "Latched while it paid well" : "Earning now: latched while it pays well";
  const what = m.kind === "odds" ? "the odds turned" : "SOL fell to your line";
  return m.endedAt ? `Latched when ${what}` : `Latched now: ${what}`;
}

function moveLine(m: MomentJson): string {
  const amount = `${sol(m.lamports, 3)} SOL`;
  if (m.movePercent === null) return `Your ${amount} kept its dollar value.`;
  const move = `${m.movePercent > 0 ? "+" : ""}${m.movePercent.toFixed(1)}%`;
  return m.endedAt
    ? `SOL moved ${move} while you were latched. Your ${amount} kept its dollar value.`
    : `SOL has moved ${move} so far. Your ${amount} is holding its dollar value.`;
}

// SOL's move during the moment as a small tinted pill: amber when it fell, mint when it rose.
function MovePill({ percent }: { percent: number | null }) {
  if (percent === null) return null;
  const rounded = Math.round(percent * 10) / 10;
  const text = `SOL ${rounded > 0 ? "+" : rounded < 0 ? "−" : ""}${Math.abs(rounded).toFixed(1)}%`;
  const tone = rounded < 0 ? "bg-amber text-amber-ink" : rounded > 0 ? "bg-mint text-mint-ink" : "bg-card text-ink-2";
  return <span className={`tabular inline-flex h-6 flex-none items-center rounded-full px-2.5 text-[12px] font-medium ${tone}`}>{text}</span>;
}

function Link({ signature, label }: { signature: string | null; label: string }) {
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

// Each time an automatic protection latched for this wallet, newest first. Hidden when there are none.
export function ProtectedMoments() {
  const wallet = useWallet();
  const [moments, setMoments] = useState<MomentJson[] | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!wallet.address) return;
      const token = await wallet.accessToken();
      if (!token) return;
      const response = await fetch("/api/moments", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ authority: wallet.address }),
      });
      if (!response.ok) return;
      const data = (await response.json()) as { moments: MomentJson[] };
      if (alive) setMoments(data.moments);
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, [wallet]);

  if (!moments || moments.length === 0) return null;
  return (
    <section aria-labelledby="moments-title" className="mt-8">
      <h2 id="moments-title" className="flex items-center gap-2 text-[13px] font-medium text-muted">
        <ShieldIcon className="size-4 text-forest" />
        Protected moments
      </h2>
      <ol className="mt-3 grid gap-3">
        {moments.map((m) => (
          <li key={`${m.kind}-${m.startedAt}`} className="rounded-[20px] bg-paper px-5 py-4 shadow-card">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[15px] font-medium">
                {headline(m)}
                <MovePill percent={m.movePercent} />
              </p>
              <time dateTime={new Date(m.startedAt).toISOString()} className="tabular text-[13px] text-muted">
                {when.format(m.startedAt)}
              </time>
            </div>
            <p className="tabular mt-1 text-sm text-muted">{moveLine(m)}</p>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <Link signature={m.lockSignature} label="Latched" />
              <Link signature={m.unlockSignature} label="Unlatched" />
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
