import Link from "next/link";
import { GLYPHS } from "../kit";
import { Glyph, icons, Section } from "./ui";

const RULES = [
  { label: "Latch and unlatch your SOL", value: "Allowed", allowed: true },
  { label: "Withdraw or send SOL", value: "Blocked by Phoenix", allowed: false },
  { label: "Change your rules", value: "Only you", allowed: false },
] as const;

// What Latch's automation key may do in the user's Phoenix account, and the proof it is enforced on chain.
export function PermissionsCard() {
  return (
    <Section title="What autopilot can do" icon={icons.bolt}>
      <ul className="mt-0.5">
        {RULES.map((rule) => (
          <li
            key={rule.label}
            className="flex items-center justify-between gap-3 border-t border-line py-[11px] text-[14px] text-ink-2 first:border-t-0 first:pt-1"
          >
            <span>{rule.label}</span>
            <span
              className={`inline-flex flex-none items-center gap-[5px] text-[13px] font-semibold whitespace-nowrap ${rule.allowed ? "text-forest" : "text-muted"}`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="size-3.5 flex-none"
              >
                {rule.allowed ? icons.check : icons.lock}
              </svg>
              {rule.value}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-[16px] bg-forest bg-(image:--forest-dash) p-3.5 text-mint">
        <Glyph className="size-[22px]">{icons.shield}</Glyph>
        <p className="text-[14.5px] text-white">
          <b className="font-semibold">Enforced on chain.</b> Phoenix lets the automation key latch and unlatch, and nothing
          else. Withdrawals need your wallet.
        </p>
        <Link
          href="/proof"
          className="group col-start-2 inline-flex w-fit items-center gap-0.5 text-[13px] font-semibold text-mint"
        >
          See every move on chain
          <Glyph className="size-[15px] transition-transform duration-250 ease-out-expo group-hover:translate-x-0.5">
            {GLYPHS.arrow}
          </Glyph>
        </Link>
      </div>
    </Section>
  );
}
