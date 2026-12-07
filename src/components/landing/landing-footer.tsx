"use client";

import Link from "next/link";
import { usd } from "@/lib/client/format";
import { Ico, LogoMark, SolMark, Tok } from "./icons";
import { eventDay, oddsShort } from "./landing-data";
import { useMarket } from "./use-market";
import { nextMoment, useBacktest, useDropOdds, useMinute } from "./use-live";

const GITHUB = "https://github.com/mitgajera/latch";

const COLUMNS: { title: string; links: { label: string; href: string; out?: boolean }[] }[] = [
  {
    title: "Product",
    links: [
      { label: "Home", href: "/app" },
      { label: "Protect", href: "/app/protect" },
      { label: "Earn", href: "/app/earn" },
      { label: "Activity", href: "/app/activity" },
    ],
  },
  {
    title: "Learn",
    links: [
      { label: "How it works", href: "#story" },
      { label: "The three shields", href: "#shields" },
      { label: "Guide", href: "/learn" },
      { label: "Questions", href: "/learn#faq" },
    ],
  },
  {
    title: "Proof",
    links: [
      { label: "Mainnet proof", href: "/proof" },
      { label: "Source code", href: GITHUB, out: true },
      { label: "Safety model", href: "#trust" },
      { label: "Get help", href: "/learn#help" },
    ],
  },
];

function FooterLink({ label, href, out }: { label: string; href: string; out?: boolean }) {
  if (out) {
    return (
      <a href={href} target="_blank" rel="noreferrer">
        {label}
        <Ico name="out" />
      </a>
    );
  }
  if (href.startsWith("#")) return <a href={href}>{label}</a>;
  return <Link href={href}>{label}</Link>;
}

export function LandingFooter() {
  const { market } = useMarket();
  const now = useMinute();
  const moment = now === null ? null : nextMoment(now);
  const odds = useDropOdds();
  const backtest = useBacktest();
  const lead = backtest?.leadMinutes ?? 30;
  const hold = (backtest?.holdAfterMinutes ?? 120) / 60;

  return (
    <footer>
      <div className="wrap">
        <div className="f-top">
          <div className="f-brand">
            <Link className="brand" href="/" aria-label="Latch home">
              <LogoMark />
              latch
            </Link>
            <p>Your SOL&apos;s autopilot. Locks the dollar value before the big moments, earns while it holds, lets go after.</p>
            <div className="f-soc">
              <a href={GITHUB} target="_blank" rel="noreferrer" aria-label="Latch source on GitHub">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 .8a11.5 11.5 0 0 0-3.6 22.4c.6.1.8-.2.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.7 1.3 3.3 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.4-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0c2.2-1.5 3.2-1.2 3.2-1.2.6 1.6.2 2.8.1 3.1.7.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A11.5 11.5 0 0 0 12 .8z" />
                </svg>
              </a>
            </div>
          </div>
          <nav className="f-cols" aria-label="Footer">
            {COLUMNS.map((column) => (
              <div key={column.title}>
                <h4>{column.title}</h4>
                {column.links.map((link) => (
                  <FooterLink key={link.label} {...link} />
                ))}
              </div>
            ))}
          </nav>
          <ul className="f-live" aria-label="Live status">
            <li>
              <span>SOL price</span>
              <b>
                <SolMark style={{ width: 18, height: 18 }} />
                <span>{market ? usd(market.markPriceMicroUsd) : "‒"}</span>
              </b>
            </li>
            <li>
              <span>Next moment</span>
              <b>{moment ? `${moment.kind === "rates" ? "Fed" : "CPI"} · ${eventDay(moment.at)}` : "‒"}</b>
            </li>
            <li>
              <span>Odds today</span>
              <b>
                <Tok name="kalshi" title="Kalshi" />
                <span>{odds ? oddsShort(odds.percent) : "‒"}</span>
              </b>
            </li>
          </ul>
        </div>
        <ol className="f-notes">
          <li>
            <span>1</span>
            <span>
              Past Phoenix hourly prices around Fed and CPI moments, latched {lead} minutes before, let go {hold} hours after. Not a promise. Latching gives up any rise while latched.
            </span>
          </li>
          <li>
            <span>2</span>
            <span>Odds come from public Kalshi markets and refresh every minute.</span>
          </li>
          <li>
            <span>3</span>
            <span>The earning rate is today&apos;s hourly rate over a year. It changes every hour and can go below zero. The Earnings guard can unlatch when it does.</span>
          </li>
          <li>
            <span>4</span>
            <span>Not audited yet. Phoenix is not available to people in the United States, Canada or the United Kingdom. You can still open the app.</span>
          </li>
        </ol>
        <div className="f-bot">
          <span className="built">
            © 2026 Latch · Built on <Tok name="phoenix" title="Phoenix" />
            Phoenix and <SolMark />
            Solana
          </span>
          <nav aria-label="More">
            <Link href="/learn">Guide</Link>
            <Link href="/learn#risks">Risks</Link>
            <Link href="/learn#safety">Safety</Link>
          </nav>
        </div>
      </div>
      <div className="f-big wrap" aria-hidden="true">
        <svg viewBox="0 0 1000 250">
          <defs>
            <linearGradient id="lnd-wm-fade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#cdeedd" stopOpacity=".2" />
              <stop offset="1" stopColor="#cdeedd" stopOpacity="0" />
            </linearGradient>
          </defs>
          <g fill="url(#lnd-wm-fade)">
            <svg x="0" y="20" width="250" height="250" viewBox="0 0 32 32">
              <rect x="6" y="3" width="5.2" height="24" rx="2.6" />
              <rect x="6" y="21.8" width="17" height="5.2" rx="2.6" />
              <path d="M21.5 12.5h3.2a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3h-3.2" fill="none" stroke="url(#lnd-wm-fade)" strokeWidth="3" strokeLinecap="round" />
            </svg>
            <text x="262" y="226" textLength="738" lengthAdjust="spacingAndGlyphs" fontFamily="General Sans, ui-sans-serif, system-ui, sans-serif" fontWeight="600" fontSize="290" letterSpacing="-12">
              latch
            </text>
          </g>
        </svg>
      </div>
    </footer>
  );
}
