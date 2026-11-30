import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Profile · Latch",
  description: "Your wallet, your Phoenix account and your Latch settings.",
};

// Placeholder until the profile screen lands.
export default function ProfilePage() {
  return (
    <main className="flex flex-1 flex-col items-start gap-4 px-5 py-16 lg:px-14">
      <h1 className="font-display text-[40px] leading-none font-medium tracking-[-0.04em]">Profile</h1>
      <p className="text-muted">Your wallet, Phoenix account and settings will live here.</p>
      <Link href="/app" className="font-medium text-forest underline underline-offset-2">
        Back to Latch
      </Link>
    </main>
  );
}
