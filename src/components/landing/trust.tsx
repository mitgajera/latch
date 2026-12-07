"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { KeyIcon, ShieldIcon } from "@/components/icons";
import { GLYPHS, Glyph } from "@/components/kit";
import { proofLabel } from "@/lib/client/proof";
import { container, sectionTitle } from "./styles";
import { useRecentMoves } from "./use-live";

const RULES = [
  { label: "Latch and unlatch", value: "Allowed", allowed: true },
  { label: "Withdraw or send SOL", value: "Blocked", allowed: false },
  { label: "Change your rules", value: "Only you", allowed: false },
] as const;

const CHECKS = [
  {
    title: "A price guard before every signature",
    body: "Right before you sign, Latch rebuilds the quote. If it would lock less than you were shown, it stops and shows you the new number first.",
  },
  {
    title: "Every transaction checked",
    body: "Latch builds each latch and unlatch itself, with a price limit it will not go past. Anything Phoenix builds for you is checked before your wallet sees it.",
  },
];

const short = (signature: string) => `${signature.slice(0, 4)}…${signature.slice(-4)}`;

function Card({ children }: { children: ReactNode }) {
  return <div className="grid content-start gap-3.5 rounded-[24px] bg-white/[.06] p-[22px] ring-1 ring-mint/15 ring-inset">{children}</div>;
}

const cardTitle = "font-display text-[21px] leading-[1.15] font-medium tracking-[-0.02em] text-white";
const row = "border-t border-mint/15 first:border-t-0";

function Moves() {
  const moves = useRecentMoves(3);
  if (moves === null) {
    return (
      <ul aria-busy="true">
        {[0, 1, 2].map((i) => (
          <li key={i} className={`${row} py-3`}>
            <span aria-hidden="true" className="block h-4 rounded bg-white/10 motion-safe:animate-pulse" />
          </li>
        ))}
      </ul>
    );
  }
  if (moves.length === 0) return <p className="text-[14px] text-forest-soft">The proof page lists every move once Solana answers.</p>;
  return (
    <ul>
      {moves.map((move) => (
        <li key={move.signature} className={`${row} grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5 py-2.5 text-[13px]`}>
          <span className="rounded-full bg-mint/15 px-2 py-0.5 text-[11.5px] font-semibold text-mint">{proofLabel(move)}</span>
          <code className="truncate font-mono text-[12px] text-forest-soft">{short(move.signature)}</code>
          <a
            href={`https://solscan.io/tx/${move.signature}`}
            target="_blank"
            rel="noreferrer"
            aria-label={`${proofLabel(move)} on Solscan`}
            className="rounded-md text-forest-soft hover:text-white focus-visible:outline-mint"
          >
            <Glyph className="size-3.5">{GLYPHS.out}</Glyph>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function Trust() {
  return (
    <section id="safe" aria-labelledby="safe-title" className="lnd-night scroll-mt-8 text-mint">
      <div className={`${container} py-24 lg:py-32`}>
        <div className="mx-auto max-w-[820px] text-center">
          <h2 id="safe-title" className={`${sectionTitle} text-white`}>
            <span className="block text-forest-soft">Your keys. Your Phoenix account.</span>
            Latch only holds the switch.
          </h2>
          <p className="mx-auto mt-5 max-w-[54ch] text-[17px] leading-relaxed text-forest-soft">
            Latch is a thin layer over Phoenix, a fully on-chain exchange on Solana. Your SOL never passes through us.
          </p>
        </div>

        <div className="mt-12 grid gap-3.5 lg:grid-cols-3">
          <Card>
            <div aria-hidden="true" className="flex gap-2.5">
              <span className="grid h-16 flex-1 place-items-center rounded-2xl bg-mint text-mint-ink">
                <KeyIcon className="size-6" />
              </span>
              <span className="grid h-16 flex-1 place-items-center rounded-2xl bg-white/[.06] ring-1 ring-mint/15 ring-inset">
                <Glyph className="size-6">{GLYPHS.bolt}</Glyph>
              </span>
              <span className="grid h-16 flex-1 place-items-center rounded-2xl bg-white/[.06] ring-1 ring-mint/15 ring-inset">
                <Glyph className="size-6">{GLYPHS.lock}</Glyph>
              </span>
            </div>
            <h3 className={cardTitle}>Only your wallet can withdraw</h3>
            <p className="text-[14.5px] leading-relaxed text-forest-soft">Your SOL sits in your own Phoenix account, never with Latch. Phoenix enforces it on chain.</p>
          </Card>
          <Card>
            <h3 className={cardTitle}>Autopilot is a switch, not a vault</h3>
            <ul>
              {RULES.map((rule) => (
                <li key={rule.label} className={`${row} flex justify-between gap-2.5 py-2.5 text-[14px] text-white`}>
                  <span>{rule.label}</span>
                  <span className={`inline-flex items-center gap-1.5 text-[13px] font-semibold whitespace-nowrap ${rule.allowed ? "text-mint" : "text-forest-soft"}`}>
                    <Glyph className="size-3.5">{rule.allowed ? GLYPHS.check : GLYPHS.lock}</Glyph>
                    {rule.value}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <h3 className={cardTitle}>Every move on Solscan</h3>
            <Moves />
            <Link href="/proof" className="inline-flex w-fit items-center gap-1 rounded-md text-[13.5px] font-semibold text-white underline-offset-4 hover:underline focus-visible:outline-mint">
              See every move on the proof page
              <Glyph className="size-3.5">{GLYPHS.arrow}</Glyph>
            </Link>
          </Card>
        </div>

        <ul className="mt-3.5 grid gap-3.5 lg:grid-cols-3">
          {CHECKS.map((check) => (
            <li key={check.title} className="flex gap-3.5 rounded-[24px] p-[22px] ring-1 ring-mint/15 ring-inset">
              <ShieldIcon className="mt-0.5 size-5 flex-none text-mint" />
              <div>
                <h3 className="text-[15px] font-semibold text-white">{check.title}</h3>
                <p className="mt-1.5 text-[14px] leading-relaxed text-forest-soft">{check.body}</p>
              </div>
            </li>
          ))}
          <li className="flex gap-3.5 rounded-[24px] bg-amber p-[22px] text-amber-ink">
            <Glyph className="mt-0.5 size-5 flex-none">{GLYPHS.guard}</Glyph>
            <div>
              <h3 className="text-[15px] font-semibold">Not audited yet</h3>
              <p className="mt-1.5 text-[14px] leading-relaxed">
                Latch is new, and its code has not had an independent security audit. Start with an amount you are comfortable with.
              </p>
            </div>
          </li>
        </ul>
      </div>
    </section>
  );
}
