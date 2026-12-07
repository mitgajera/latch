"use client";

import Link from "next/link";
import { useAppData } from "@/components/app-data";
import { AppMain } from "@/components/app-shell";
import { EventShield } from "@/components/event-shield";
import { useAutopilotActive } from "@/components/home-signals";
import { GLYPHS, Glyph } from "@/components/kit";

// Shown across the top while autopilot is on: what it may do, and where the proof is.
function AutopilotBar() {
  return (
    <div role="status" className="mb-[18px] flex items-center gap-3 rounded-2xl bg-mint px-3.5 py-3 text-[13.5px] text-mint-ink">
      <span aria-hidden="true" className="relative h-[22px] w-9 flex-none rounded-full bg-forest shadow-[inset_0_1px_2px_rgba(0,0,0,.25)]">
        <span className="absolute top-[3px] right-[3px] size-4 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,.3)]" />
      </span>
      <p className="min-w-0 flex-1">
        <b className="font-semibold">Autopilot on.</b> It can latch and unlatch, never withdraw.
      </p>
      <Link href="/proof" className="group inline-flex flex-none items-center gap-0.5 text-[13px] font-semibold">
        Proof
        <Glyph className="size-[15px] transition-transform duration-250 group-hover:translate-x-0.5">{GLYPHS.chev}</Glyph>
      </Link>
    </div>
  );
}

export function ProtectScreen() {
  const { account } = useAppData();
  const autopilot = useAutopilotActive();
  return (
    <AppMain>
      {autopilot && <AutopilotBar />}
      <EventShield latched={account?.status === "latched"} />
    </AppMain>
  );
}
