"use client";

import Link from "next/link";
import { countLabel, solAmount } from "@/lib/client/proof";
import { useProof } from "./use-proof";

// A one-line, live summary of Latch on mainnet that links to /proof. Made to sit on any light surface,
// such as the landing page. Shows nothing until the chain has answered, and nothing if it cannot.
export function ProofStrip({ className = "" }: { className?: string }) {
  const state = useProof();
  if (state.status !== "ready") return null;
  const { proof, stale } = state;
  const latched = BigInt(proof.latchedLamports) > 0n;
  const facts = [
    latched ? `${solAmount(proof.latchedLamports)} SOL latched now` : null,
    countLabel(proof.latches, "latch", "latches", proof.totalsComplete),
    countLabel(proof.unlatches, "unlatch", "unlatches", proof.totalsComplete),
    countLabel(proof.settlements, "settlement", "settlements", proof.totalsComplete),
  ].filter(Boolean);

  return (
    <Link
      href="/proof"
      className={`group inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-[20px] bg-paper px-4 py-2.5 text-[14px] shadow-pill hover:text-forest ${className}`}
    >
      <span className="flex items-center gap-2 font-medium">
        <span aria-hidden="true" className={`size-2 flex-none rounded-full ${stale ? "bg-decor" : "bg-live motion-safe:animate-live"}`} />
        Live on Solana mainnet
      </span>
      <span className="tabular text-muted group-hover:text-forest">{facts.join(" · ")}</span>
      <span className="font-medium underline decoration-line underline-offset-4 group-hover:decoration-forest">See the proof</span>
    </Link>
  );
}
