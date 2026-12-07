"use client";

import type { ProofKind } from "@/lib/client/proof";
import { Ico } from "./icons";
import { useRecentMoves } from "./use-live";

const RULES = [
  { label: "Latch and unlatch", value: "Allowed", allowed: true },
  { label: "Withdraw or send SOL", value: "Blocked", allowed: false },
  { label: "Change your rules", value: "Only you", allowed: false },
] as const;

const LABELS: Record<ProofKind, string> = {
  setup: "Setup",
  latch: "Latch",
  unlatch: "Unlatch",
  settle: "Settle",
  returned: "Returned",
};

const short = (signature: string) => `${signature.slice(0, 4)}…${signature.slice(-4)}`;

function Moves() {
  const moves = useRecentMoves(3);
  if (moves === null) {
    return (
      <ul className="tx" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <li key={i}>
            <span className="sk" />
          </li>
        ))}
      </ul>
    );
  }
  if (moves.length === 0) return <p>The proof page lists every move once Solana answers.</p>;
  return (
    <ul className="tx">
      {moves.map((move) => (
        <li key={move.signature}>
          <span className="s">{LABELS[move.kind]}</span>
          <code>{short(move.signature)}</code>
          <a href={`https://solscan.io/tx/${move.signature}`} target="_blank" rel="noreferrer" aria-label={`${LABELS[move.kind]} on Solscan`}>
            <Ico name="out" />
          </a>
        </li>
      ))}
    </ul>
  );
}

export function Trust() {
  return (
    <section className="trust-sec" id="trust">
      <div className="wrap">
        <div className="sec-h reveal">
          <h2>
            <span className="m">Your keys. Your Phoenix account.</span>
            Latch only holds the switch.
          </h2>
          <p className="sec-p">Latch is a thin layer over Phoenix, a fully on-chain exchange on Solana. Your SOL never passes through us.</p>
        </div>
        <div className="tgrid">
          <div className="tc reveal">
            <div className="keys" aria-hidden="true">
              <span className="k on">
                <Ico name="wallet" />
              </span>
              <span className="k">
                <Ico name="key" />
              </span>
              <span className="k">
                <Ico name="lock" />
              </span>
            </div>
            <h3>Only your wallet can withdraw</h3>
            <p>Your SOL sits in your own Phoenix account, never with Latch. Phoenix enforces it on chain.</p>
          </div>
          <div className="tc reveal">
            <h3>Autopilot is a switch, not a vault</h3>
            <ul className="perm">
              {RULES.map((rule) => (
                <li key={rule.label}>
                  <span>{rule.label}</span>
                  <span className={`st ${rule.allowed ? "ok" : "no"}`}>
                    <Ico name={rule.allowed ? "check" : "lock"} />
                    {rule.value}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="tc reveal">
            <h3>Every move on Solscan</h3>
            <Moves />
          </div>
        </div>
      </div>
    </section>
  );
}
