"use client";

import { GLYPHS, Glyph, panel } from "./kit";
import { useWallet } from "./wallet";

const RULES = [
  { icon: GLYPHS.calendar, title: "Event Shield", hint: "Latch before Fed and CPI, let go after" },
  { icon: GLYPHS.odds, title: "Odds Shield", hint: "Latch when the odds of a big drop run high" },
  { icon: GLYPHS.floor, title: "Price Shield", hint: "A floor: latch if SOL falls to your price" },
  { icon: GLYPHS.guard, title: "Earnings guard", hint: "Let go when being latched starts to cost you" },
];

// What the rules are, for a visitor who has not signed in yet. Each one turns on after sign-in.
export function RulesPreview() {
  const wallet = useWallet();
  return (
    <section aria-labelledby="rules-preview-title" className={`${panel} lift py-1.5`}>
      <h2 id="rules-preview-title" className="sr-only">
        Rules
      </h2>
      <ul>
        {RULES.map((rule) => (
          <li key={rule.title} className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 border-t border-line py-3.5 first:border-t-0">
            <span className="grid size-9 place-items-center rounded-xl bg-forest text-mint">
              <Glyph>{rule.icon}</Glyph>
            </span>
            <span className="min-w-0">
              <b className="block font-display text-[16.5px] leading-tight font-medium tracking-[-0.01em]">{rule.title}</b>
              <small className="block text-[12.5px] text-muted">{rule.hint}</small>
            </span>
            <span aria-hidden="true" className="relative h-[31px] w-[51px] rounded-full bg-disabled">
              <span className="absolute top-0.5 left-0.5 size-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,.15),0_1px_1px_rgba(0,0,0,.16)]" />
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3.5 pb-2.5">
        <button
          type="button"
          onClick={wallet.login}
          disabled={!wallet.configured || !wallet.ready}
          className="press h-10 rounded-full bg-forest px-4 text-sm font-semibold text-mint shadow-held hover:bg-forest-hover disabled:cursor-not-allowed disabled:bg-disabled disabled:text-muted disabled:shadow-none"
        >
          Sign in to set rules
        </button>
        <span className="text-[12.5px] text-muted">Latch can latch and unlatch for you, never withdraw.</span>
      </div>
    </section>
  );
}
