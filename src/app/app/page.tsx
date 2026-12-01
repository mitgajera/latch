import type { Metadata } from "next";
import { BottomNav } from "@/components/bottom-nav";
import { LatchApp } from "@/components/latch-app";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Latch your SOL · Latch",
  description: "Lock the dollar value of your SOL in one tap and keep the SOL. See the big moments ahead and unlatch any time.",
  path: "/app",
});

export default function Home() {
  return (
    <>
      <LatchApp />
      <BottomNav />
    </>
  );
}
