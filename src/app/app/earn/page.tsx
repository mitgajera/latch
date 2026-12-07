import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { EarnScreen } from "./earn-screen";

export const metadata: Metadata = pageMetadata({
  title: "Earn · Latch",
  description: "What a latch earns right now, paid every hour, and how to keep free SOL earning while it waits.",
  path: "/app/earn",
});

export default function EarnPage() {
  return <EarnScreen />;
}
