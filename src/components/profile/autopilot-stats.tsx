"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useAutopilotActive } from "../home-signals";
import { countAutopilot } from "./history-summary";
import { icons, Pill, Section, Shimmer } from "./ui";
import type { History, Loadable } from "./use-profile-data";

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="py-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tabular mt-1 font-display text-[22px] leading-tight font-medium tracking-[-0.02em]">{value}</dd>
    </div>
  );
}

function whenLabel(seconds: number): string {
  return new Date(seconds * 1000).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

// What autopilot has done for this wallet: whether it is on, and the latches and unlatches it made itself.
export function AutopilotStats({ history }: { history: Loadable<History> }) {
  const active = useAutopilotActive();
  const counts = history.status === "ready" ? countAutopilot(history.value.entries) : null;
  const pill =
    active === null ? <Shimmer className="h-6 w-14" /> : active ? <Pill tone="mint">On</Pill> : <Pill tone="plain">Off</Pill>;

  return (
    <Section title="Autopilot so far" icon={icons.bolt} action={pill}>
      <dl className="mt-1 grid grid-cols-2 [&>*]:border-line [&>*:nth-child(even)]:border-l [&>*:nth-child(even)]:pl-4 [&>*:nth-child(n+3)]:border-t">
        <Stat label="Latched for you" value={counts ? counts.latches : history.status === "error" ? "‒" : <Shimmer className="mt-1 h-6 w-8" />} />
        <Stat label="Unlatched for you" value={counts ? counts.unlatches : history.status === "error" ? "‒" : <Shimmer className="mt-1 h-6 w-8" />} />
        <div className="col-span-2 py-3">
          <dt className="text-xs text-muted">Last move</dt>
          <dd className="tabular mt-1 text-[15px]">
            {counts ? (counts.lastAt === null ? "None yet" : whenLabel(counts.lastAt)) : history.status === "error" ? "‒" : <Shimmer className="mt-1 h-4 w-32" />}
          </dd>
        </div>
      </dl>
      <p className="mt-1 text-[13px] text-muted">
        {active
          ? "It latches before the moments and lines you set on Protect, and lets go after."
          : "Turn it on from Protect and Latch can protect you while you are away."}{" "}
        <Link href="/app/protect" className="font-medium text-forest underline-offset-4 hover:underline">
          Protect
        </Link>
      </p>
    </Section>
  );
}
