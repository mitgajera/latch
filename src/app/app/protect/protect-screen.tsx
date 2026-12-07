"use client";

import { useAppData } from "@/components/app-data";
import { AppMain } from "@/components/app-shell";
import { EventShield } from "@/components/event-shield";

export function ProtectScreen() {
  const { account } = useAppData();
  return (
    <AppMain>
      <EventShield latched={account?.status === "latched"} />
    </AppMain>
  );
}
