import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Learn · Latch",
  description: "How Latch works, what it costs and what the risks are, in plain words.",
};

// Placeholder until the learn page lands.
export default function LearnPage() {
  return (
    <main className="flex flex-1 flex-col items-start gap-4 px-5 py-16 lg:px-14">
      <h1 className="font-display text-[40px] leading-none font-medium tracking-[-0.04em]">Learn</h1>
      <p className="text-muted">How Latch works, what it costs and what the risks are.</p>
      <Link href="/app" className="font-medium text-forest underline underline-offset-2">
        Open the app
      </Link>
    </main>
  );
}
