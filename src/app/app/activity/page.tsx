import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { ActivityScreen } from "./activity-screen";

export const metadata: Metadata = pageMetadata({
  title: "Activity · Latch",
  description: "Every latch, unlatch and return of SOL from your Latch account.",
  path: "/app/activity",
});

export default function ActivityPage() {
  return <ActivityScreen />;
}
