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

// SOL's move during the moment, in words and colour: rust when it fell, forest when it rose.
function MoveText({ percent, forest }: { percent: number | null; forest: boolean }) {
  if (percent === null) return null;
  const rounded = Math.round(percent * 10) / 10;
  const text = `${rounded > 0 ? "+" : rounded < 0 ? "−" : ""}${Math.abs(rounded).toFixed(1)}%`;
  const tone = rounded < 0 ? (forest ? "text-risk" : "text-[#9a3412]") : forest ? "text-mint" : "text-forest";
  return (
    <span>
      SOL <span className={`tabular ${tone}`}>{text}</span>
    </span>
  );
}

function Link({ signature, label }: { signature: string | null; label: string }) {
  if (!signature) return null;
  return (
    <a
      href={`https://solscan.io/tx/${signature}`}
      target="_blank"
      rel="noopener noreferrer"
      className="group/link inline-flex items-center gap-0.5 font-semibold"
    >
      {label}
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-3.5 transition-transform duration-200 ease-out-expo group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5">
        <path d="M8 16 16 8M9.5 8H16v6.5" />
      </svg>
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
    <section aria-label="Protected moments" className="mt-6">
      <ol className="grid gap-3.5 md:grid-cols-2">
        {moments.map((m, i) => {
          const forest = i === 0;
          return (
            <li
              key={`${m.kind}-${m.startedAt}`}
              className={`lift grid gap-2.5 overflow-hidden rounded-[24px] p-4 ${forest ? "forest-card text-mint shadow-held" : "bg-paper shadow-panel"}`}
            >
              <div className="flex items-center justify-between gap-3 text-[12.5px] font-semibold">
                <span className="flex items-center gap-1.5">
                  <ShieldIcon className="size-4" />
                  {headline(m)}
                </span>
                <time dateTime={new Date(m.startedAt).toISOString()} className="tabular font-medium opacity-70">
                  {when.format(m.startedAt)}
                </time>
              </div>
              <p className={`flex flex-wrap items-baseline gap-x-2.5 font-display text-[22px] leading-tight font-medium tracking-[-0.02em] ${forest ? "text-white" : ""}`}>
                <MoveText percent={m.movePercent} forest={forest} />
                <span className="tabular">{m.endedAt ? "kept" : "holding"} {sol(m.lamports, 3)} SOL</span>
              </p>
              <p className={`tabular text-[13px] ${forest ? "text-mint/80" : "text-muted"}`}>{moveLine(m)}</p>
              <p className={`flex flex-wrap gap-x-4 gap-y-1 text-[13px] ${forest ? "text-mint" : "text-forest"}`}>
                <Link signature={m.lockSignature} label="Latched" />
                <Link signature={m.unlockSignature} label="Unlatched" />
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
