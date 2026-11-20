import type { Metadata } from "next";
import { ActivityScreen } from "./activity-screen";

export const metadata: Metadata = {
  title: "Activity · Latch",
  description: "Every latch, unlatch and return of SOL from your Latch account.",
};

export default function ActivityPage() {
  return <ActivityScreen />;
}
