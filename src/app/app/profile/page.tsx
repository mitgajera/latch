import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { ProfileScreen } from "./profile-screen";

export const metadata: Metadata = pageMetadata({
  title: "Profile · Latch",
  description: "Your wallet, your Phoenix account and your Latch settings.",
  path: "/app/profile",
});

export default function ProfilePage() {
  return <ProfileScreen />;
}
