import Link from "next/link";
import type { ReactNode } from "react";
import { Contents, type ContentsItem } from "./contents";
import { FlowDiagram, MoveExample, SafetyScale } from "./diagrams";
import {
  LiveAnnualRate,
  LiveBuilderFee,
  LiveBuilderFeeNote,
  LiveDirection,
  LiveExampleFee,
  LiveExamplePerDay,
  LiveMinimum,
  LivePrice,
  LiveRoomLeft,
  LiveSlippage,
  LiveTakerFee,
  LiveTakerFeeBps,
} from "./live-market";

const SECTIONS: ContentsItem[] = [
  { id: "how-it-works", label: "How Latch works" },
  { id: "costs", label: "What it costs" },
  { id: "earning", label: "Earning, and when it costs" },
  { id: "staking", label: "Latching instead of staking" },
  { id: "risks", label: "Risks in plain words" },
  { id: "safety", label: "How Latch keeps you safe" },
  { id: "glossary", label: "Glossary" },
  { id: "faq", label: "Questions" },
  { id: "help", label: "Get help" },
];

const ISSUES_URL = "https://github.com/mitgajera/latch/issues";
const PHOENIX_URL = "https://phoenix.trade";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6 border-t border-line pt-12 pb-4 first:border-t-0 first:pt-0 lg:pt-16">
      <h2
        id={`${id}-title`}
        className="font-display text-[28px] leading-[1.15] font-medium tracking-[-0.03em] text-balance lg:text-[34px]"
      >
        {title}
      </h2>
      <div className="mt-5 space-y-5">{children}</div>
    </section>
  );
}

function P({ children }: { children: ReactNode }) {
  return <p className="max-w-[66ch] text-[16px] leading-[1.7] text-pretty text-ink-2 lg:text-[17px]">{children}</p>;
}

function H3({ children }: { children: ReactNode }) {
  return <h3 className="font-display text-[18px] leading-snug font-medium tracking-[-0.015em] text-ink lg:text-[19px]">{children}</h3>;
}

function Strong({ children }: { children: ReactNode }) {
  return <strong className="font-medium text-ink">{children}</strong>;
}

function A({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="font-medium text-forest underline decoration-forest/30 underline-offset-[3px] hover:decoration-forest"
    >
      {children}
    </a>
  );
}

function Steps() {
  const steps: { title: string; body: ReactNode }[] = [
    {
      title: "Your SOL goes into your own Phoenix account",
      body: (
        <>
          Phoenix is an exchange that runs entirely on Solana. Latch deposits your SOL into a Phoenix account that
          belongs to your wallet, where it works as <Strong>collateral</Strong>: backing that Phoenix counts at up to 80%
          of its value. Only your wallet can take it out.
        </>
      ),
    },
    {
      title: "A position of the same size holds the dollar value",
      body: (
        <>
          In the same transaction, Latch opens a 1x SOL short on Phoenix&apos;s perpetual market, the same size as your
          SOL. In plain words: a position that gains a dollar for every dollar your SOL loses, and gives back a dollar
          for every dollar it gains. Perpetual means it has no end date, so it stays open until you unlatch.
        </>
      ),
    },
    {
      title: "SOL moves, your dollars stay put",
      body: (
        <>
          When SOL falls, the position makes up the difference. When SOL rises, the position gives the gain back.
          Together they stay close to the dollar value you locked, and while you are latched you earn or pay a little
          every hour.
        </>
      ),
    },
    {
      title: "Unlatch whenever you like",
      body: (
        <>
          Unlatch closes the position and sends your SOL back to your wallet in one transaction. If closing leaves a
          small amount owed (fees, or an hourly cost), Phoenix keeps a little SOL back as a <Strong>reserve</Strong>.
          Latch then offers <Strong>Finish and bring it back</Strong>: one more approval that swaps a little more of the
          reserve than is owed and returns the rest of the SOL. Anything gained in dollars, earnings included, stays in your
          Phoenix account as dollars.
        </>
      ),
    },
  ];
  return (
    <ol className="space-y-6">
      {steps.map((step, i) => (
        <li key={step.title} className="grid grid-cols-[32px_1fr] gap-x-4">
          <span
            className="tabular mt-0.5 flex size-8 items-center justify-center rounded-full bg-forest text-[14px] font-medium text-paper"
            aria-hidden="true"
          >
            {i + 1}
          </span>
          <div>
            <H3>{step.title}</H3>
            <p className="mt-1.5 max-w-[62ch] text-[16px] leading-[1.7] text-pretty text-ink-2 lg:text-[17px]">{step.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function CostRow({ name, value, children }: { name: string; value: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-1 py-4">
      <dt className="font-display text-[17px] font-medium tracking-[-0.01em] text-ink">{name}</dt>
      <dd className="tabular text-right text-[17px] font-medium text-ink">{value}</dd>
      <dd className="col-span-2 max-w-[56ch] text-[15px] leading-[1.6] text-muted sm:col-span-1">{children}</dd>
    </div>
  );
}

function Point({ title, tone, children }: { title: string; tone: "risk" | "safe"; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[28px_1fr] gap-x-4 py-5">
      <span
        className={`mt-0.5 flex size-7 items-center justify-center rounded-full ${tone === "risk" ? "bg-amber text-amber-ink" : "bg-mint text-mint-ink"}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" className="size-[18px]">
          {tone === "risk" ? <path d="M12 6.5v7M12 17.5v.01" /> : <path d="M5 12.5l4.5 4.5L19 7.5" />}
        </svg>
      </span>
      <div>
        <H3>{title}</H3>
        <div className="mt-1.5 max-w-[62ch] space-y-3 text-[16px] leading-[1.7] text-pretty text-ink-2 lg:text-[17px]">{children}</div>
      </div>
    </li>
  );
}

const GLOSSARY: { term: string; meaning: ReactNode }[] = [
  { term: "Latch", meaning: "Lock the dollar value of some of your SOL while you keep the SOL." },
  { term: "Unlatch", meaning: "End a latch. The position closes and your SOL comes back to your wallet." },
  {
    term: "Collateral",
    meaning: "SOL that backs the position. It sits in your own Phoenix account, and Phoenix counts it at up to 80% of its value.",
  },
  {
    term: "Earning (funding)",
    meaning:
      "The hourly payment between the two sides of Phoenix's market. While it is positive you are paid; while it is negative you pay.",
  },
  {
    term: "Safety and the at-risk price",
    meaning:
      "How far SOL can rise before your latch is in danger. Very safe, Watch or At risk, with the exact SOL price where Phoenix would close the position.",
  },
  {
    term: "Reserve",
    meaning: "A little SOL Phoenix keeps back after an unlatch until a small amount owed is cleared. It is still yours.",
  },
  {
    term: "Phoenix",
    meaning: "The exchange on Solana that Latch is built on. Your account there belongs to your wallet.",
  },
];

const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: "Do I need to know how trading works?",
    a: "No. You choose an amount and press Latch. Before your wallet opens, the review shows the dollar value you lock at the least, the fee, what you would earn or pay a day, and when the latch would be at risk.",
  },
  {
    q: "Where is my SOL while it is latched?",
    a: "In your own Phoenix account, which belongs to your wallet. Latch holds no keys and cannot move it. Only your wallet can withdraw.",
  },
  {
    q: "Can I unlatch at any time?",
    a: "Yes. There is no lock-up period. Unlatching closes the position and returns your SOL in one transaction. If a small reserve is kept back, it comes back after one more approval in the app.",
  },
  {
    q: "What happens to dollars I gain or earn?",
    a: "They stay in your Phoenix account as dollars. Unlatch brings back SOL only, so after SOL falls, or after earning, part of your locked value is left there in dollars. Latch shows the amount, and you can withdraw it on phoenix.trade.",
  },
  {
    q: "Why might I get fewer SOL back than I put in?",
    a: "Latch keeps dollars steady, not the number of SOL. If SOL rose while you were latched, the same dollar value is fewer SOL. Fees, and any hourly cost, also come out of what you get back.",
  },
  {
    q: "What happens if earnings turn negative?",
    a: "You pay a little each hour instead of earning, and your dollar value slowly shrinks. The latched screen says Costing instead of Earning and shows how much a day, so you can decide whether to stay latched.",
  },
  {
    q: "How much can I latch?",
    a: (
      <>
        From <LiveMinimum /> up to Phoenix&apos;s limit of 1,000 SOL per person. Phoenix sizes positions in steps of that
        minimum, so any part of your amount that does not fill a whole step is deposited but not locked.
      </>
    ),
  },
  {
    q: "Are these real transactions?",
    a: "Yes. Phoenix runs only on Solana mainnet, so every latch and unlatch is a real transaction with real SOL. Start with a small amount.",
  },
  {
    q: "Why can I not latch from my country?",
    a: "Phoenix's terms exclude the United States, Canada and the United Kingdom, so Latch is not for use there. Visitors from those countries see a notice.",
  },
];

export function LearnArticle() {
  return (
    <main id="main" className="mx-auto w-full max-w-[1120px] flex-1 px-5 pt-8 pb-16 lg:px-8 lg:pt-[52px] lg:pb-24">
      <header className="max-w-[720px]">
        <h1 className="font-display text-[40px] leading-none font-medium tracking-[-0.04em] lg:text-[56px]">Learn</h1>
        <p className="mt-5 max-w-[56ch] text-[18px] leading-[1.6] text-pretty text-ink-2 lg:text-[20px]">
          How Latch works, what it costs, how it earns and what can go wrong. Everything a careful SOL holder should know
          before latching.
        </p>
      </header>

      <div className="mt-10 lg:mt-14 lg:grid lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-16">
        <aside>
          <Contents items={SECTIONS} />
        </aside>

        <article className="min-w-0 max-w-[720px]">
          <Section id="how-it-works" title="How Latch works">
            <P>
              Latch keeps the dollar value of your SOL steady while you keep the SOL. Here is what happens when you press
              Latch.
            </P>
            <Steps />
            <FlowDiagram />
            <P>
              What that means in numbers: latch 10 SOL at $100 and you hold $1,000, whichever way SOL goes. The one thing
              that changes is how many SOL those dollars are worth when you unlatch.
            </P>
            <MoveExample />
          </Section>

          <Section id="costs" title="What it costs">
            <P>
              Every cost of a latch or an unlatch is in the review before your wallet opens. These are today&apos;s
              numbers, read live from Phoenix.
            </P>
            <dl className="divide-y divide-line border-y border-line">
              <CostRow name="Phoenix's fee" value={<LiveTakerFee />}>
                Charged on the dollar value each time you latch and each time you unlatch. Latch quotes it rounded up to
                the next whole basis point (<LiveTakerFeeBps /> here), so the quote never understates it. On 10 SOL at today&apos;s price that is about <LiveExampleFee /> each
                way.
              </CostRow>
              <CostRow name="Price protection" value={<LiveSlippage />}>
                The most the price may move against you while your order fills. Orders fill in full within that limit or
                not at all, and the review shows the dollar value you lock at the least.
              </CostRow>
              <CostRow name="First-time setup" value="About 0.04 SOL">
                Once, on your first latch: rent to create your Phoenix account, paid by your wallet.
              </CostRow>
              <CostRow name="Network fees" value="A fraction of a cent">
                Solana&apos;s fee for each transaction, paid by your wallet. Some wallets add a small priority fee on top.
                Latch keeps about 0.0004 SOL in your wallet to cover fees and rent.
              </CostRow>
              <CostRow name="Latch's own fee" value={<LiveBuilderFee />}>
                <LiveBuilderFeeNote />
              </CostRow>
            </dl>
            <P>
              If you unlatch with a small amount owed, clearing it swaps a little of your reserved SOL through Phoenix,
              at the market price less a small allowance for price movement. It sells slightly more than is owed so a
              worse fill still clears it, and the extra stays in your Phoenix account as dollars. That step can also pay
              rent for up to two token accounts and a capped priority fee of at most about 0.0014 SOL.
            </P>
          </Section>

          <Section id="earning" title="Earning, and when it costs">
            <P>
              Phoenix&apos;s market keeps its SOL price close to the real price with a payment that flows between its two
              sides every hour, called funding. When more traders are positioned for SOL to rise, they pay the side that
              holds the price steady, which is you. When that balance flips, you pay them instead.
            </P>
            <div className="rounded-[24px] bg-sky px-5 py-5 text-sky-ink sm:px-6">
              <dl className="grid gap-5 sm:grid-cols-2">
                <div>
                  <dt className="text-[13px]">Today&apos;s rate, as a yearly figure</dt>
                  <dd className="tabular mt-1 font-display text-[34px] leading-none font-medium tracking-[-0.03em]">
                    <LiveAnnualRate />
                  </dd>
                </div>
                <div>
                  <dt className="text-[13px]">On 10 SOL at <LivePrice /></dt>
                  <dd className="tabular mt-1 font-display text-[34px] leading-none font-medium tracking-[-0.03em]">
                    <LiveExamplePerDay /> <span className="text-[17px] tracking-normal">a day</span>
                  </dd>
                </div>
              </dl>
              <p className="mt-4 max-w-[60ch] text-[14px] leading-[1.6]">
                The yearly figure is this hour&apos;s rate times the 8,760 hours in a year. It changes every hour, can turn
                negative, and is not a promised return. <LiveDirection />
              </p>
            </div>
            <P>
              While latched, the app shows whether you are earning or paying right now, how much a day, and what has
              built up so far. Earnings build up in your Phoenix account as dollars, and they stay there when you
              unlatch: Latch brings back SOL, not dollars, so you would withdraw them on phoenix.trade. The hourly
              payments can end up larger than the fees, or smaller. Nothing about them is fixed.
            </P>
          </Section>

          <Section id="staking" title="Latching instead of staking">
            <P>
              Latched SOL is working as collateral on Phoenix, so it cannot earn staking rewards at the same time. While
              it is latched, what it can earn comes from the hourly payments above instead.
            </P>
            <P>
              Phoenix does not accept staked SOL as collateral today, so SOL you have staked would need to be unstaked
              before you could latch it. If you stake now, weigh the rewards you would give up against today&apos;s rate.
            </P>
          </Section>

          <Section id="risks" title="Risks in plain words">
            <P>Latch removes the swings in SOL&apos;s price. It does not remove every risk. These are the ones to know.</P>
            <ul className="divide-y divide-line">
              <Point title="If SOL rises a very long way" tone="risk">
                <p>
                  Your SOL backs the position. If SOL climbed far enough, that backing would no longer cover it, and
                  Phoenix would close the position and keep part of your SOL. Phoenix calls this liquidation.
                </p>
                <p>
                  For a typical latch that point is around 4.5 times the price you latched at. The app shows your exact
                  at-risk price and a safety level, and you can unlatch at any time before then.
                </p>
              </Point>
            </ul>
            <SafetyScale />
            <ul className="divide-y divide-line border-t border-line">
              <Point title="Earnings can turn into a cost" tone="risk">
                <p>
                  When the hourly rate is negative you pay it, and your dollar value slowly shrinks for as long as it
                  stays that way.
                </p>
              </Point>
              <Point title="Fees and price movement" tone="risk">
                <p>
                  Phoenix charges its fee to latch and again to unlatch, and each order may fill a little away from the
                  price on screen, within the price protection. If SOL rose while you were latched, the dollars you keep
                  are fewer SOL than you started with.
                </p>
              </Point>
              <Point title="A reserve after unlatching" tone="risk">
                <p>
                  If unlatching leaves a small amount owed, part of your SOL stays in your Phoenix account until it is
                  cleared. It is still yours, and Latch offers to clear it and bring the rest back in one approval. If
                  Phoenix asks for a sign-in for that step, Latch cannot finish it yet, and the SOL stays safe in your
                  Phoenix account.
                </p>
              </Point>
              <Point title="Smart contract and platform risk" tone="risk">
                <p>
                  While latched, your SOL sits in Phoenix&apos;s programs on Solana. A bug in Phoenix or in Latch, an
                  outage, or a change to Phoenix&apos;s rules could affect your funds or delay an unlatch.
                </p>
              </Point>
              <Point title="Not audited" tone="risk">
                <p>
                  No security audit has been done on Latch. Some parts, like the one-approval settlement, have so far been
                  tested only against Phoenix&apos;s programs run locally. Use small amounts.
                </p>
              </Point>
            </ul>
          </Section>

          <Section id="safety" title="How Latch keeps you safe">
            <ul className="divide-y divide-line">
              <Point title="You keep custody" tone="safe">
                <p>
                  Latch holds no keys and cannot move your funds. The Latch server builds each transaction unsigned, and
                  your wallet signs and sends it. The one exception is first-time setup: your wallet signs it, and Latch
                  passes it to Phoenix, which adds its own signature to create your account.
                </p>
              </Point>
              <Point title="A price guard before you sign" tone="safe">
                <p>
                  Right before your wallet opens, the latch is rebuilt at the live price. It goes to your wallet only if
                  it deposits the same SOL, locks at least as many dollars, and its worst price is no worse than the quote
                  on screen. Otherwise you are asked to check the new numbers.
                </p>
              </Point>
              <Point title="Every order has a price limit" tone="safe">
                <p>
                  Latching and unlatching each carry the price protection above, and each order fills in full or not at
                  all. There is no half-finished latch.
                </p>
              </Point>
              <Point title="Phoenix's parts are checked first" tone="safe">
                <p>
                  Setup and settlement include instructions that Phoenix prepares, so Latch checks them against a short
                  list of what is allowed. Setup may only create your own Phoenix account, which cannot move funds, plus
                  a capped network priority fee. Settlement must be Phoenix&apos;s swap with a minimum that covers what is
                  owed, may not touch your other token accounts, and is simulated before you are asked to sign.
                </p>
              </Point>
              <Point title="Limits set by Phoenix" tone="safe">
                <p>
                  Phoenix accepts up to 1,000 SOL per person and 50,000 SOL across the whole exchange today. Latch reads
                  the live limits and never deposits more than the room left: <LiveRoomLeft /> across Phoenix right now.
                </p>
              </Point>
              <Point title="Where Latch is available" tone="safe">
                <p>
                  Phoenix&apos;s terms exclude the United States, Canada and the United Kingdom. Visitors from those
                  countries see a notice in the app, and Latch&apos;s Blink refuses them.
                </p>
              </Point>
            </ul>
          </Section>

          <Section id="glossary" title="Glossary">
            <dl className="divide-y divide-line border-t border-line">
              {GLOSSARY.map((entry) => (
                <div key={entry.term} className="grid gap-x-8 gap-y-1 py-4 sm:grid-cols-[180px_minmax(0,1fr)]">
                  <dt className="font-display text-[17px] font-medium tracking-[-0.01em]">{entry.term}</dt>
                  <dd className="max-w-[56ch] text-[15px] leading-[1.6] text-ink-2">{entry.meaning}</dd>
                </div>
              ))}
            </dl>
          </Section>

          <Section id="faq" title="Questions">
            <div className="divide-y divide-line border-t border-line">
              {FAQ.map((item) => (
                <details key={item.q} className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-display text-[17px] font-medium tracking-[-0.01em] [&::-webkit-details-marker]:hidden">
                    <span>{item.q}</span>
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      strokeLinecap="round"
                      aria-hidden="true"
                      className="size-5 flex-none text-muted transition-transform duration-200 group-open:rotate-45"
                    >
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </summary>
                  <p className="max-w-[62ch] pb-5 text-[16px] leading-[1.7] text-pretty text-ink-2">{item.a}</p>
                </details>
              ))}
            </div>
          </Section>

          <Section id="help" title="Get help">
            <P>
              Found a problem, or something on this page that is unclear? Open an issue on <A href={ISSUES_URL}>GitHub</A>
              . For questions about Phoenix itself, its accounts and its rules, go to <A href={PHOENIX_URL}>phoenix.trade</A>
              .
            </P>
            <div className="pt-2">
              <Link
                href="/app"
                className="inline-flex h-12 items-center rounded-full bg-ink px-6 text-[15px] font-medium text-paper transition-colors duration-150 hover:bg-[#26251f]"
              >
                Open Latch
              </Link>
            </div>
          </Section>
        </article>
      </div>
    </main>
  );
}
