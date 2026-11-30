import type { Metadata } from "next";
import { ProfileScreen } from "./profile-screen";

export const metadata: Metadata = {
  title: "Profile · Latch",
  description: "Your wallet, your Phoenix account and your Latch settings.",
};

export default function ProfilePage() {
  return <ProfileScreen />;
}
