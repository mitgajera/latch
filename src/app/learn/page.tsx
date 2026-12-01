import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { LearnArticle } from "@/components/learn/learn-article";
import { LearnShell } from "@/components/learn/learn-shell";

export const metadata: Metadata = pageMetadata({
  title: "Learn · Latch",
  description:
    "How Latch locks the dollar value of your SOL, what it costs, how it earns, the risks and how it keeps you safe, in plain words.",
  path: "/learn",
});

export default function LearnPage() {
  return (
    <LearnShell>
      <LearnArticle />
    </LearnShell>
  );
}
