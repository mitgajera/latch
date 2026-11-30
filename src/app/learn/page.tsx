import type { Metadata } from "next";
import { LearnArticle } from "@/components/learn/learn-article";
import { LearnShell } from "@/components/learn/learn-shell";

export const metadata: Metadata = {
  title: "Learn · Latch",
  description:
    "How Latch locks the dollar value of your SOL, what it costs, how it earns, the risks and how it keeps you safe, in plain words.",
};

export default function LearnPage() {
  return (
    <LearnShell>
      <LearnArticle />
    </LearnShell>
  );
}
