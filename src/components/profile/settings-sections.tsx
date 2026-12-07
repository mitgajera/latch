"use client";

import type { AmountUnit } from "@/lib/client/preferences";
import { btnLine } from "../buttons";
import { SlidingPill, useSlidingPill } from "../kit";
import { showWelcomeAgain, useWelcomeDismissed } from "../welcome";
import { Group, icons, LinkRow, Row, Section } from "./ui";

const UNITS: { id: AmountUnit; label: string }[] = [
  { id: "sol", label: "SOL" },
  { id: "usd", label: "USD" },
];

export function PreferencesSection({ unit, onUnit }: { unit: AmountUnit; onUnit: (unit: AmountUnit) => void }) {
  const unitGroup = useSlidingPill<HTMLDivElement>(unit);
  return (
    <Section title="Preferences">
      <Group>
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-3 py-[11px]">
          <div className="min-w-0 flex-1 basis-[220px]">
            <p id="unit-label" className="text-[14.5px] font-semibold">
              Show amounts in
            </p>
            <p className="mt-0.5 text-[12.5px] text-muted">Your wallet balance shows this first. Saved on this device.</p>
          </div>
          <div ref={unitGroup} role="radiogroup" aria-labelledby="unit-label" className="relative isolate flex rounded-full bg-card p-1">
            <SlidingPill className="rounded-full bg-paper shadow-[0_1px_2px_rgba(11,11,10,.08),0_0_0_1px_var(--color-line)]" />
            {UNITS.map((option) => {
              const checked = unit === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  tabIndex={checked ? 0 : -1}
                  onClick={() => onUnit(option.id)}
                  onKeyDown={(event) => {
                    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
                    event.preventDefault();
                    const next = UNITS[(UNITS.indexOf(option) + 1) % UNITS.length];
                    onUnit(next.id);
                    (event.currentTarget.parentElement?.querySelector(`[data-unit="${next.id}"]`) as HTMLElement | null)?.focus();
                  }}
                  data-unit={option.id}
                  className={`h-8 min-w-14 rounded-full px-3.5 text-sm transition-colors duration-250 ${checked ? "font-medium text-ink" : "text-muted hover:text-ink"}`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
        <WelcomeRow />
      </Group>
    </Section>
  );
}

function WelcomeRow() {
  const dismissed = useWelcomeDismissed();
  return (
    <Row
      label="Welcome cards"
      detail={
        dismissed
          ? "Hidden. Bring back the three cards about latching on Overview."
          : "Shown on Overview until you dismiss them. Saved on this device."
      }
    >
      <button
        type="button"
        onClick={() => showWelcomeAgain()}
        disabled={!dismissed}
        className={btnLine}
      >
        {dismissed ? "Show again" : "Showing"}
      </button>
    </Row>
  );
}

export function HelpSection() {
  return (
    <Section title="Help">
      <Group>
        <LinkRow href="/learn" icon={icons.book} label="How Latch works" detail="What happens when you latch and unlatch" />
        <LinkRow href="https://phoenix.trade" icon={icons.venue} label="Phoenix" detail="Where your account lives, on Solana" />
        <LinkRow
          href="https://github.com/mitgajera/latch/issues"
          icon={icons.help}
          label="Get help"
          detail="Report a problem or ask a question on GitHub"
        />
      </Group>
    </Section>
  );
}
