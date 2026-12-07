import Link from "next/link";
import { Glyph, icons, Section } from "./ui";

const RULES = [
  { label: "Latch and unlatch your SOL", value: "Allowed", allowed: true },
  { label: "Withdraw or send SOL", value: "Blocked by Phoenix", allowed: false },
  { label: "Change your rules", value: "Only you", allowed: false },
] as const;

// What Latch's automation key may do in the user's Phoenix account, and the proof it is enforced on chain.
export function PermissionsCard() {
  return (
    <Section title="What autopilot can do">
      <ul className="-my-1 divide-y divide-line">
        {RULES.map((rule) => (
          <li key={rule.label} className="flex items-center justify-between gap-3 py-3 text-[14.5px]">
            <span>{rule.label}</span>
            <span className={`flex flex-none items-center gap-1.5 text-[13.5px] font-semibold ${rule.allowed ? "text-forest" : "text-ink-2"}`}>
              <Glyph className="size-[15px]">{rule.allowed ? icons.check : icons.lock}</Glyph>
              {rule.value}
            </span>
          </li>
        ))}
      </ul>
      <div className="relative mt-3 flex gap-3 overflow-hidden rounded-[16px] bg-forest p-4 text-[14px] text-mint">
        <Glyph className="mt-px size-[20px]">{icons.shield}</Glyph>
        <p>
          <b className="font-semibold text-paper">Enforced on chain.</b> Phoenix lets the automation key latch and unlatch, and nothing
          else. Withdrawals need your wallet.
          <Link href="/proof" className="mt-1.5 flex w-fit items-center gap-1 font-semibold text-paper underline-offset-2 hover:underline">
            See every move on chain
            <Glyph className="size-3.5">{icons.arrow}</Glyph>
          </Link>
        </p>
      </div>
    </Section>
  );
}
