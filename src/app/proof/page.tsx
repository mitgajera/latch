import type { Metadata } from "next";
import { LearnShell } from "@/components/learn/learn-shell";
import { ProofView } from "@/components/proof/proof-view";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Live proof · Latch",
  description: "Latch's real activity on Solana mainnet, read from the chain, with every transaction linked on Solscan.",
  path: "/proof",
});

export default function ProofPage() {
  return (
    <LearnShell>
      <ProofView />
    </LearnShell>
  );
}
