import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { ProtectScreen } from "./protect-screen";

export const metadata: Metadata = pageMetadata({
  title: "Protect · Latch",
  description: "Set the rules once: Latch latches your SOL before big moments, when the odds turn or when SOL falls to your line, and lets go after.",
  path: "/app/protect",
});

export default function ProtectPage() {
  return <ProtectScreen />;
}
