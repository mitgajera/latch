import { container, sectionTitle } from "./styles";

const QUESTIONS: { q: string; a: string[] }[] = [
  {
    q: "What does latching do?",
    a: [
      "It keeps the dollar value of your SOL steady. Latch puts your SOL in your own Phoenix account and pairs it with a matching position that gains when SOL falls and loses when SOL rises, so the two cancel out.",
      "You keep the SOL the whole time. Only its dollar value stops moving.",
    ],
  },
  {
    q: "What does it cost?",
    a: [
      "A small Phoenix trading fee when you latch and again when you unlatch. The review step shows that fee in dollars before you sign.",
      "Solana network fees are tiny. The first time, setting up your Phoenix account costs about 0.04 SOL, once. While latched, you pay the hourly rate when it is negative and earn it when it is positive.",
    ],
  },
  {
    q: "Can I lose money?",
    a: [
      "Yes, in a few ways. If SOL climbs very far, several times the price you latched at, Phoenix can close your latch on its own and you would lose part of what you put in. Latch shows that exact price before you sign and warns you as SOL gets closer to it.",
      "When the hourly rate is negative, latching costs a little each hour. Fees apply each way. And Latch and Phoenix are software: bugs, outages or a problem on Solana could cause losses.",
    ],
  },
  {
    q: "Why not just sell?",
    a: [
      "Selling takes you out of SOL, and getting back in means buying again later, at whatever the price is then, with fees both ways. Latching keeps your SOL in an account you own, and unlatching puts it back in the market in one step.",
    ],
  },
  {
    q: "Do I keep staking rewards?",
    a: [
      "No. Latched SOL is put to work holding your value in your Phoenix account, so it cannot be staked at the same time. If you stake today, compare what staking pays with today's rate before you latch.",
    ],
  },
  {
    q: "Where is my SOL?",
    a: [
      "In a Phoenix account owned by your wallet, on Solana. Latch cannot move it and only your wallet can withdraw. After you unlatch it returns to your wallet, apart from a small reserve. Once settlement clears, you bring that back yourself with one more approval in the app.",
    ],
  },
  {
    q: "Which countries can use it?",
    a: [
      "Phoenix's terms do not allow use from the United States, Canada or the United Kingdom, so Latch is not for people there. Check the rules where you live.",
    ],
  },
];

function PlusIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      aria-hidden="true"
      className="size-5 flex-none transition-transform duration-300 ease-out group-open:rotate-45 motion-reduce:transition-none"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function Faq() {
  return (
    <section aria-labelledby="faq-title" className={`${container} grid gap-10 py-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:py-28`}>
      <h2 id="faq-title" className={`${sectionTitle} lg:sticky lg:top-12 lg:self-start`}>
        Questions, answered plainly.
      </h2>
      <div className="border-b border-line">
        {QUESTIONS.map(({ q, a }) => (
          <details key={q} className="group border-t border-line">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-lg py-6 font-display text-[20px] leading-snug font-medium tracking-[-0.02em] transition-colors hover:text-forest sm:text-[22px] [&::-webkit-details-marker]:hidden">
              {q}
              <PlusIcon />
            </summary>
            <div className="flex max-w-[620px] flex-col gap-3 pb-7 text-[16px] leading-relaxed text-ink-2">
              {a.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
