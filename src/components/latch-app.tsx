"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useAppData, type Account } from "./app-data";
import { AppMain } from "./app-shell";
import { AssetPicker, AssetPreview, useAssets } from "./asset-picker";
import { useNow } from "./event-shield";
import { Figure, usdFormat } from "./figure";
import { GLYPHS, Glyph, PanelHead, Tag, TokenLogo, panel } from "./kit";
import { LatchCard } from "./latch-card";
import { useAutopilotActive, useDropChance, useLatchedSince, useShieldedMoments } from "./home-signals";
import { LatchedCard, LatchedChartCard, ShareActions } from "./latched-view";
import { Simulator } from "./simulator";
import { ChartState } from "./state-panel";
import { useSend } from "./use-send";
import { Welcome } from "./welcome";
import { useWallet } from "./wallet";
import type { LatchPreview } from "@/lib/client/api";
import { sol, usd } from "@/lib/client/format";
import { buildUnlatch } from "@/lib/client/unlatch";
import { upcomingEvents, type MarketEvent } from "@/lib/events/calendar";
import { annualizedPercent, formatAnnualPercent } from "@/lib/latch/rate";

const CENT_MICRO_USD = 10_000n;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const microUsd = usdFormat();

function LeftoverNotice({ account, onChanged }: { account: Account; onChanged: () => void }) {
  const wallet = useWallet();
  const send = useSend(onChanged);
  let text: string;
  if (account.status === "settling") {
    text = `Your last unlatch has one step left: ${usd(account.debtMicroUsd)} in fees to settle from your SOL, then the rest comes back to your wallet.`;
  } else if (account.status === "reserve") {
    text = account.autopilot
      ? `${sol(account.reserveLamports, 3)} SOL is ready in your Phoenix account for autopilot. Turn autopilot off first if you want it back in your wallet.`
      : `${sol(account.reserveLamports, 3)} SOL from your last unlatch is still in your Phoenix account, ready to come back to your wallet.`;
  } else if (account.status === "cash") {
    // Dust under a cent left after settling is not worth a banner that would read "$0.00".
    if (BigInt(account.usdcMicroUsd) < CENT_MICRO_USD) return null;
    text = `${usd(account.usdcMicroUsd)} from your last unlatch is still in your Phoenix account as dollars.`;
  } else {
    return null;
  }

  const bringBack = () => {
    const authority = wallet.address;
    if (!authority) return;
    void send.run((setLabel) => buildUnlatch(authority, wallet.signMessage, "There is nothing left to bring back.", setLabel));
  };

  return (
    <div role="status" className="tabular mb-3.5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-sky px-3.5 py-3 text-[13.5px] text-sky-ink">
      <span className="min-w-0 flex-1">{text}</span>
      {((account.status === "reserve" && !account.autopilot) || account.status === "settling") && wallet.canSign && send.state.status !== "done" && (
        <button
          type="button"
          onClick={bringBack}
          disabled={send.locked}
          className="press shrink-0 rounded-full bg-sky-ink px-3.5 py-1.5 font-semibold text-paper disabled:opacity-60"
        >
          {send.state.status === "working"
            ? send.state.label
            : account.status === "settling"
              ? "Finish and bring it back"
              : "Bring it back"}
        </button>
      )}
      {send.state.status === "done" && (
        <span>
          On its way back to your wallet.{" "}
          <a
            href={`https://solscan.io/tx/${send.state.signature}`}
            target="_blank"
            rel="noreferrer"
            className="font-semibold underline underline-offset-2"
          >
            View on Solscan
          </a>
        </span>
      )}
      {send.state.status === "stopped" && <span className="text-amber-ink">{send.state.message}</span>}
    </div>
  );
}

const SIGN_IN_PROMPT_DELAY_MS = 4_000;
const SIGN_IN_PROMPTED_KEY = "latch:sign-in-prompted";

function alreadyPrompted(): boolean {
  try {
    return window.sessionStorage.getItem(SIGN_IN_PROMPTED_KEY) === "1";
  } catch {
    return false;
  }
}

function markPrompted() {
  try {
    window.sessionStorage.setItem(SIGN_IN_PROMPTED_KEY, "1");
  } catch {
    // Not saved; the visitor may see the prompt once more on their next visit this session.
  }
}

// A signed-out visitor gets Privy's sign-in window a few seconds after the app opens, once per browser
// session: closing it means no, so it does not come back until a new session.
function useSignInPrompt(wallet: ReturnType<typeof useWallet>) {
  const { configured, ready, address, login } = wallet;
  useEffect(() => {
    if (!configured || !ready || address || alreadyPrompted()) return;
    const timer = setTimeout(() => {
      markPrompted();
      login();
    }, SIGN_IN_PROMPT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [configured, ready, address, login]);
}

// "2d 4h", "5h 12m", "18m": short enough for a status line and a tag.
function shortCountdown(at: number, now: number): string {
  const left = Math.max(0, at - now);
  if (left >= DAY) return `${Math.floor(left / DAY)}d ${Math.floor((left % DAY) / HOUR)}h`;
  if (left >= HOUR) return `${Math.floor(left / HOUR)}h ${Math.floor((left % HOUR) / MINUTE)}m`;
  return `${Math.max(1, Math.floor(left / MINUTE))}m`;
}

function shortName(event: MarketEvent): string {
  return event.kind === "rates" ? "Fed" : "CPI";
}

function eventName(event: MarketEvent): string {
  return event.kind === "rates" ? "Fed decision" : "CPI report";
}

// Days are counted on the US Eastern calendar, the one the announcements and the rows use.
const ET = "America/New_York";
const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: ET });
const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: ET });
const etDate = new Intl.DateTimeFormat("en-CA", { timeZone: ET });

// "Fed decision today.", "CPI report tomorrow.", "Fed decision on Wednesday.", "CPI report on Jan 13."
function nextHeadline(event: MarketEvent | undefined, now: number | null): string {
  if (!event || now === null) return "No big moments this week.";
  const days = Math.round((Date.parse(etDate.format(event.at)) - Date.parse(etDate.format(now))) / DAY);
  const when = days <= 0 ? "today" : days === 1 ? "tomorrow" : days < 7 ? `on ${weekday.format(event.at)}` : `on ${monthDay.format(event.at)}`;
  return `${eventName(event)} ${when}.`;
}

function HomeTitle({ lead, children }: { lead: string; children: ReactNode }) {
  return (
    <h1 className="font-display text-[28px] leading-[1.06] font-medium tracking-[-0.032em] text-balance md:text-[38px] lg:text-[46px]">
      <span className="block text-muted">{lead}</span>
      <span className="block">{children}</span>
    </h1>
  );
}

const rowDay = new Intl.DateTimeFormat("en-US", { weekday: "short", day: "numeric", month: "short", timeZone: ET });
const rowTime = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: ET });

// The status ribbon under the heading: the SOL's mode and how long until the next big moment.
function StatusRow({ latched, autopilot, next, now }: { latched: boolean; autopilot: boolean; next: MarketEvent | null; now: number | null }) {
  return (
    <div role="status" className="mt-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-ink-2">
      <span
        className={`inline-flex h-7 items-center gap-[7px] rounded-full pr-[11px] pl-[9px] font-semibold transition-colors duration-400 ${
          latched ? "bg-forest text-mint" : "bg-paper text-ink-2 shadow-hairline"
        }`}
      >
        <span className={`relative size-[7px] rounded-full ${latched ? "bg-current" : "bg-decor"}`}>
          {latched && <span className="absolute inset-0 rounded-full bg-current motion-safe:animate-ping-soft" />}
        </span>
        {latched ? "Protected" : "Free"}
      </span>
      <span>{autopilot ? "Autopilot on" : latched ? "Dollar value held" : "Moves with SOL"}</span>
      {next && now !== null && (
        <>
          <span aria-hidden="true" className="size-[3px] rounded-full bg-decor" />
          <span>
            {shortName(next)} in <b className="tabular font-semibold">{shortCountdown(next.at, now)}</b>
          </span>
        </>
      )}
    </div>
  );
}

function ComingUp({ events, now, drop, latched, shielded }: { events: MarketEvent[]; now: number | null; drop: { percent: number; url: string } | null; latched: boolean; shielded: Set<number> | null }) {
  return (
    <section className={`${panel} lift`}>
      <PanelHead title="Coming up">
        <Link href="/app/protect" className="group inline-flex items-center gap-0.5 text-[13px] font-semibold text-forest">
          Rules
          <Glyph className="size-[15px] transition-transform duration-250 ease-out-expo group-hover:translate-x-0.5">{GLYPHS.chev}</Glyph>
        </Link>
      </PanelHead>
      {now === null ? (
        <div className="h-[150px] animate-pulse rounded-xl bg-card motion-reduce:animate-none" />
      ) : (
        <ul className="stagger">
          {events.map((event) => (
            <li key={event.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-t border-line py-[11px] first:border-t-0 first:pt-0.5">
              <span className={`grid size-9 place-items-center rounded-xl ${latched || shielded?.has(event.at) ? "bg-forest text-mint" : "bg-card text-ink-2"}`}>
                <Glyph>{GLYPHS.calendar}</Glyph>
              </span>
              <span className="min-w-0">
                <b className="block truncate text-[14.5px] font-semibold">{eventName(event)}</b>
                <small className="tabular block text-[12.5px] text-muted">
                  {rowDay.format(event.at)} · {rowTime.format(event.at)} ET
                </small>
              </span>
              <Tag on={latched || shielded?.has(event.at)} className="tabular">
                {latched || shielded?.has(event.at) ? "Shielded" : `in ${shortCountdown(event.at, now)}`}
              </Tag>
            </li>
          ))}
          {drop && (
            <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-t border-line py-[11px]">
              <span className="grid size-9 place-items-center rounded-xl bg-card text-ink-2">
                <Glyph>{GLYPHS.odds}</Glyph>
              </span>
              <span className="min-w-0">
                <b className="block truncate text-[14.5px] font-semibold">Big drop today</b>
                <a
                  href={drop.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-[12.5px] text-muted hover:text-ink"
                >
                  <TokenLogo name="kalshi" size={16} />
                  A 10% fall, odds from Kalshi
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </span>
              <Tag className="tabular">{drop.percent < 1 ? "<1" : Math.round(drop.percent)}%</Tag>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

function Stat({ label, children, sub }: { label: string; children: ReactNode; sub: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-0.5 border-l border-chart-guide px-3 first:border-l-0 first:pl-0.5 lg:px-[22px] lg:first:pl-3.5">
      <span className="text-xs text-muted">{label}</span>
      <span className="tabular truncate font-display text-[23px] leading-tight font-medium tracking-[-0.02em] lg:text-[30px]">{children}</span>
      <span className="truncate text-[11.5px] text-muted">{sub}</span>
    </div>
  );
}

// What holding the dollar value has kept compared with plain SOL right now. When SOL is up instead,
// says so rather than showing a loss as a saving.
function Saved({ summary, priceMicroUsd }: { summary: Extract<Account, { status: "latched" }>; priceMicroUsd: string }) {
  const marketNow = (BigInt(summary.shortLamports) * BigInt(priceMicroUsd)) / 1_000_000_000n;
  const diff = BigInt(summary.heldValueMicroUsd) - marketNow;
  return (
    <Stat label={diff >= 0n ? "Saved" : "SOL is up"} sub={diff >= 0n ? "by protection" : "since you latched"}>
      <Figure value={Number(diff < 0n ? -diff : diff)} format={microUsd} animate="roll" cents="small" />
    </Stat>
  );
}

function Stats({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-3 py-1 lg:rounded-[20px] lg:bg-paper lg:px-1.5 lg:py-[18px] lg:shadow-panel">{children}</div>;
}

export function HomeScreen() {
  const wallet = useWallet();
  useSignInPrompt(wallet);
  const { market, price, prices, marketDown, account, accountError, accountLoading, staking, refresh, afterSend, holding, setHolding } = useAppData();
  const now = useNow();
  const autopilot = useAutopilotActive() === true;
  const shielded = useShieldedMoments();
  const events = now === null ? [] : upcomingEvents(now, 2);
  const [locked, setLocked] = useState<{ value: number; sol: number } | null>(null);

  const onPreview = useCallback((preview: LatchPreview | null, lamports: bigint | null) => {
    setLocked(
      preview && lamports
        ? { value: Number(preview.quote.lockedValueMicroUsd) / 1e6, sol: Number(lamports) / 1e9 }
        : null,
    );
  }, []);

  const latched = account?.status === "latched" ? account : null;
  const since = useLatchedSince(wallet.address, Boolean(latched));
  const drop = useDropChance(price);
  const assets = useAssets();
  const [picked, setPicked] = useState("SOL");
  // Another asset is only previewed: SOL is the one Latch can latch today. Never while a done step is on
  // screen, so a latch confirmed after switching assets still shows its result.
  const previewing = holding ? null : (assets.find((asset) => asset.symbol === picked && asset.status !== "live") ?? null);
  const rate = market ? annualizedPercent(market.hourlyFundingRate) : null;
  const walletLamports = account ? BigInt(account.walletLamports) : null;

  const notices = (
    <>
      {(accountError || marketDown) && (
        <p role="alert" className="mb-3.5 rounded-2xl bg-amber px-3.5 py-3 text-[13.5px] text-amber-ink">
          {accountError ?? "Phoenix is not responding right now. Numbers may be out of date."}
        </p>
      )}
      {account && <LeftoverNotice account={account} onChanged={afterSend} />}
    </>
  );

  if (accountLoading || (latched && !price)) {
    return (
      <AppMain>
        {notices}
        <ChartState kind="loading" className="h-[420px] lg:h-[520px]">
          Loading your account
        </ChartState>
      </AppMain>
    );
  }

  if (latched && price) {
    return (
      <AppMain>
        {notices}
        <div className="flex flex-col gap-3.5 lg:grid lg:grid-cols-[minmax(0,1.55fr)_minmax(330px,1fr)] lg:items-start lg:gap-x-8 lg:gap-y-5">
          <div className="contents lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:grid lg:gap-3.5">
            <div className="order-0 animate-rise">
              <HomeTitle lead={nextHeadline(events[0], now)}>You are latched.</HomeTitle>
              <StatusRow latched autopilot={autopilot} next={events[0] ?? null} now={now} />
            </div>
            <div className="order-2 animate-rise [animation-delay:90ms]">
              <LatchedChartCard summary={latched} priceMicroUsd={price} since={since} />
            </div>
            <div className="order-3 grid gap-3.5 animate-rise [animation-delay:135ms]">
              <Stats>
                <Stat label="Value held" sub={`${sol(latched.shortLamports, 3)} SOL`}>
                  <Figure value={Number(latched.heldValueMicroUsd)} format={microUsd} animate="roll" cents="small" />
                </Stat>
                <Stat label={BigInt(latched.fundingPerDayMicroUsd) < 0n ? "Costing" : "Earning"} sub="a year, now">
                  {rate === null ? "‒" : formatAnnualPercent(Math.abs(rate))}
                </Stat>
                <Saved summary={latched} priceMicroUsd={price} />
              </Stats>
              <ShareActions summary={latched} />
            </div>
          </div>
          <div className="contents lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:grid lg:gap-3.5">
            <div className="order-1 animate-rise [animation-delay:45ms]">
              <LatchedCard summary={latched} priceMicroUsd={price} onUnlatched={afterSend} onHoldChange={setHolding} since={since} autopilot={autopilot} />
            </div>
            <div className="order-4 animate-rise [animation-delay:180ms]">
              <ComingUp events={events} now={now} drop={drop} latched shielded={shielded} />
            </div>
          </div>
        </div>
      </AppMain>
    );
  }

  return (
    <AppMain>
      {notices}
      <div className="flex flex-col gap-3.5 lg:grid lg:grid-cols-[minmax(0,1.55fr)_minmax(330px,1fr)] lg:items-start lg:gap-x-8 lg:gap-y-5">
        <div className="contents lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:grid lg:gap-3.5">
          <div className="order-0 animate-rise">
            {wallet.address ? (
              <HomeTitle lead={nextHeadline(events[0], now)}>Your SOL is free.</HomeTitle>
            ) : (
              <HomeTitle lead="Lock the dollar value of your SOL.">Keep the SOL.</HomeTitle>
            )}
            <StatusRow latched={false} autopilot={autopilot} next={events[0] ?? null} now={now} />
            <Welcome active={account?.status === "new" || account?.status === "empty"} className="mt-5" />
          </div>
          <div className="order-2 min-w-0 animate-rise [animation-delay:90ms]">
            {prices.length > 1 && price && locked ? (
              <Simulator pricesUsd={prices} currentUsd={Number(price) / 1e6} amountSol={locked.sol} lockedValueUsd={locked.value} />
            ) : prices.length > 1 ? (
              <ChartState kind="empty" className="h-[260px] lg:h-[352px]">
                Enter an amount to see how your latch holds up.
              </ChartState>
            ) : (
              <ChartState kind="loading" className="h-[260px] lg:h-[352px]">
                Loading prices
              </ChartState>
            )}
          </div>
          <div className="order-3 animate-rise [animation-delay:135ms]">
            <Stats>
              <Stat label="In wallet" sub={walletLamports === null ? "sign in to see" : `${sol(walletLamports, 3)} SOL`}>
                {walletLamports !== null && price ? (
                  <Figure value={Number((walletLamports * BigInt(price)) / 1_000_000_000n)} format={microUsd} animate="roll" cents="small" />
                ) : (
                  "‒"
                )}
              </Stat>
              <Stat label={rate !== null && rate < 0 ? "Latched costs" : "Latched earns"} sub="a year, now">
                {rate === null ? "‒" : formatAnnualPercent(Math.abs(rate))}
              </Stat>
              <Stat label="Next moment" sub={events[0] ? events[0].title : "calendar"}>
                {events[0] && now !== null ? shortCountdown(events[0].at, now) : "‒"}
              </Stat>
            </Stats>
          </div>
        </div>
        <div className="contents lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:grid lg:gap-3.5">
          <div className="order-1 animate-rise [animation-delay:45ms]">
            {!holding && <AssetPicker assets={assets} selected={previewing?.symbol ?? "SOL"} onSelect={setPicked} />}
            {previewing && <AssetPreview asset={previewing} onBack={() => setPicked("SOL")} />}
            {/* Kept mounted while another asset is previewed, so a typed amount is not lost. */}
            <div hidden={Boolean(previewing)}>
              <LatchCard
                walletLamports={walletLamports}
                priceMicroUsd={price}
                slippageBps={market?.slippageBps ?? null}
                onPreview={onPreview}
                onLatched={afterSend}
                onHoldChange={setHolding}
                staking={staking.summary}
                onStakeChanged={refresh}
              />
            </div>
          </div>
          <div className="order-4 animate-rise [animation-delay:180ms]">
            <ComingUp events={events} now={now} drop={drop} latched={false} shielded={shielded} />
          </div>
        </div>
      </div>
    </AppMain>
  );
}
