"use client";

import { Figure, usdFormat } from "./figure";
import { FlatlineChart } from "./flatline-chart";
import { GLYPHS, Glyph } from "./kit";
import { Sheet } from "./sheet";
import { ChartState } from "./state-panel";
import { reserveSol } from "./flow-copy";
import { DoneMark, FlowStatus, FlowStep, ReviewList, ReviewRow, SolscanLink, StepHeading, primaryButton, secondaryButton, useReturnFocus } from "./flow-steps";
import { SendNote, useSend } from "./use-send";
import { useWallet } from "./wallet";
import type { AccountSummary } from "@/lib/client/api";
import { abs, hasPrice, multiple, sol, usd, usdCompact } from "@/lib/client/format";
import { buildUnlatch } from "@/lib/client/unlatch";
import { useWide } from "@/lib/client/use-wide";
import { appOrigin, parseShareCard, shareImagePath, sharePagePath, shareText, xIntentUrl, type ShareCard } from "@/lib/share";
import { useEffect, useMemo, useRef, useState } from "react";

type Latched = Extract<AccountSummary, { status: "latched" }>;
type Plan = Latched["unlatch"]["plan"];

// The account refresh that moves the screen on waits for "Done", so the done step stays on screen.
const LATER = () => {};
const microUsd = usdFormat();

const SAFETY = {
  safe: { label: "Very safe", marker: 0.22 },
  watch: { label: "Watch", marker: 0.8 },
  danger: { label: "At risk", marker: 0.95 },
} as const;

const DOT_ROWS = 5;
const DOT_COLUMNS = 10;
const DOT_STAGGER_MS = 28;

// How safe the latch is, as a grid of dots filled column by column from the left: the share of the
// way from risk back to safe (the marker's old place on the bar, read from the other end). Fills in
// once on mount, column after column; reduced motion shows it filled.
function SafetyDots({ level, label }: { level: keyof typeof SAFETY; label: string }) {
  const total = DOT_ROWS * DOT_COLUMNS;
  const filled = Math.round(total * (1 - SAFETY[level].marker));
  const tone = level === "safe" ? "bg-mint" : "bg-amber";
  return (
    <div role="img" aria-label={label} className="grid w-fit flex-none grid-flow-col grid-cols-[repeat(10,0.375rem)] grid-rows-5 gap-1">
      {Array.from({ length: total }, (_, i) => {
        const column = Math.floor(i / DOT_ROWS);
        return (
          <span
            key={i}
            style={{ transitionDelay: `${column * DOT_STAGGER_MS}ms` }}
            className={`size-1.5 rounded-full transition-[background-color,scale] duration-300 ease-out-expo starting:scale-50 starting:bg-white/15 motion-reduce:transition-none ${i < filled ? tone : "bg-white/15"}`}
          />
        );
      })}
    </div>
  );
}

type LatchedProps = { summary: Latched; priceMicroUsd: string };

function marketValue(summary: Latched, priceMicroUsd: string): bigint {
  return (BigInt(summary.shortLamports) * BigInt(priceMicroUsd)) / 1_000_000_000n;
}

// The two-tone heading over the latched Home: what is happening, then the plain statement.
export function LatchedTitle({ summary, priceMicroUsd }: LatchedProps) {
  const marketNow = marketValue(summary, priceMicroUsd);
  const diff = marketNow - BigInt(summary.heldValueMicroUsd);
  return (
    <div>
      <h1 className="font-display text-[28px] leading-[1.06] font-medium tracking-[-0.032em] text-balance md:text-[38px] lg:text-[46px]">
        <span className="block text-muted">Your {sol(summary.shortLamports)} SOL is latched.</span>
        <span className="block">
          Holding <Figure value={Number(summary.heldValueMicroUsd)} format={microUsd} animate="roll" cents="small" />.
        </span>
      </h1>
      <p className="tabular mt-2.5 max-w-[560px] text-sm text-muted">
        {diff === 0n ? (
          "SOL is exactly where you latched it."
        ) : (
          <>
            Unlatched, it would be worth <Figure value={Number(marketNow)} format={microUsd} animate="roll" /> right now,{" "}
            <Figure value={Number(diff < 0n ? -diff : diff)} format={microUsd} animate="roll" /> {diff < 0n ? "less" : "more"}. Your value has not moved.
          </>
        )}
      </p>
      <ShareActions summary={summary} />
    </div>
  );
}

// Market value against the held value since the latch, with drag-to-read.
export function LatchedChart({ summary, pricesUsd, priceMicroUsd }: LatchedProps & { pricesUsd: number[] }) {
  const wide = useWide();
  const shortSol = Number(summary.shortLamports) / 1e9;
  const held = Number(summary.heldValueMicroUsd) / 1e6;
  // Stable between renders, so the chart only compares and morphs when the prices really change.
  const market = useMemo(() => pricesUsd.map((p) => p * shortSol), [pricesUsd, shortSol]);
  const marketNow = marketValue(summary, priceMicroUsd);
  if (market.length <= 1) {
    // The page does not say whether prices are still coming or failed to load, so this stays
    // calm and static rather than pulsing as if a load were always in progress.
    return (
      <ChartState kind="empty" className="h-[260px] lg:h-[330px]">
        The chart appears once SOL prices arrive from Phoenix. Your latched value holds either way.
      </ChartState>
    );
  }
  return (
    <div className="h-[240px] lg:h-[330px]">
      <FlatlineChart
        market={market}
        heldValue={held}
        latchIndex={0}
        heldLabel={`Your latched value ${usd(summary.heldValueMicroUsd)}`}
        marketLabel={`If not latched ${usd(marketNow)}`}
        heldPill={<Figure value={Number(summary.heldValueMicroUsd)} format={microUsd} animate="roll" cents="small" />}
        marketPill={
          <>
            Market <Figure value={Number(marketNow)} format={microUsd} animate="roll" />
          </>
        }
        height={wide ? 330 : 240}
        formatAxis={(v) => usd(BigInt(Math.round(v * 1e6)))}
        formatValue={(v) => usd(BigInt(Math.round(v * 1e6)))}
        heldName="Latched"
        marketName="Market"
      />
    </div>
  );
}

// The forest card: the held value, what it earns, how safe it is, and Unlatch. Review and done
// open in a sheet over the page.
export function LatchedCard({
  summary,
  priceMicroUsd,
  onUnlatched,
  onHoldChange,
}: LatchedProps & {
  onUnlatched: () => void;
  onHoldChange?: (holding: boolean) => void;
}) {
  const wallet = useWallet();
  const send = useSend(LATER);
  const [reviewing, setReviewing] = useState(false);
  // The plan on screen when the user confirmed, for the done step.
  const [sentPlan, setSentPlan] = useState<Plan | null>(null);
  // The account read can trail the transaction, so say something while the screen catches up.
  const [movingOn, setMovingOn] = useState(false);
  const moveOn = () => {
    setMovingOn(true);
    onUnlatched();
  };

  const unlatch = () => {
    const authority = wallet.address;
    if (!authority) return;
    setSentPlan(summary.unlatch.plan);
    void send.run((setLabel) => buildUnlatch(authority, wallet.signMessage, "There is nothing to unlatch.", setLabel));
  };
  const plan = summary.unlatch.plan;
  const safety = SAFETY[summary.safety];
  const pending = BigInt(summary.unsettledFundingMicroUsd);
  const costing = BigInt(summary.fundingPerDayMicroUsd) < 0n;
  const step = send.state.status === "done" ? "done" : reviewing ? "review" : "position";
  const unlatchButton = useReturnFocus<HTMLButtonElement>(step === "review");
  // While the done step is up, the page holds its background account refresh so this screen stays.
  const showingDone = step === "done";
  useEffect(() => {
    onHoldChange?.(showingDone);
  }, [showingDone, onHoldChange]);
  useEffect(() => () => onHoldChange?.(false), [onHoldChange]);
  const openReview = () => {
    send.reset();
    setReviewing(true);
  };
  const closeReview = () => {
    if (send.busy) return;
    send.reset();
    setReviewing(false);
  };
  const reserve = reserveSol(plan.reserveLamports);
  const doneReserve = reserveSol((sentPlan ?? plan).reserveLamports);
  const backValue =
    ((BigInt(plan.withdrawNowLamports) + BigInt(plan.reserveLamports)) * BigInt(priceMicroUsd)) / 1_000_000_000n;
  const atRisk = hasPrice(summary.liquidationPriceMicroUsd)
    ? `Only at risk if SOL passes ${usd(summary.liquidationPriceMicroUsd, { cents: false })}, ${multiple(summary.liquidationPriceMicroUsd, priceMicroUsd)} today.`
    : null;

  return (
    <>
      <section
        aria-label="Your latch"
        className="forest-card relative isolate grid gap-3.5 overflow-hidden rounded-[24px] p-[18px] text-mint shadow-[0_0_0_1px_rgba(15,61,48,.2),0_30px_60px_-30px_rgba(15,61,48,.55)] md:p-[22px]"
      >
        <div className="flex items-center justify-between text-[13px]">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Glyph className="size-4">{GLYPHS.lock}</Glyph>
            Latched
          </span>
          <span className="tabular text-mint/70">at {usd(summary.entryPriceMicroUsd)} a SOL</span>
        </div>
        <div>
          <div className="font-display text-[46px] leading-none font-medium tracking-[-0.035em] text-white">
            <Figure value={Number(summary.heldValueMicroUsd)} format={microUsd} animate="roll" cents="small" />
          </div>
          <p className="mt-1.5 text-[13px] text-mint/75">Locked in dollars, in your own Phoenix account</p>
        </div>
        <dl className="grid grid-cols-2 gap-3 border-t border-white/12 pt-3.5 text-[13px]">
          <div>
            <dt className="text-mint/70">{costing ? "Costing" : "Earning"}</dt>
            <dd className={`tabular mt-0.5 font-display text-xl font-medium tracking-[-0.02em] ${costing ? "text-amber" : "text-white"}`}>
              <Figure value={Number(abs(summary.fundingPerDayMicroUsd))} format={microUsd} animate="roll" />
              <span className="text-sm text-mint/70"> a day</span>
            </dd>
            <p className="tabular mt-0.5 text-xs text-mint/70">
              {usd(pending) === "$0.00" ? (
                costing ? (
                  "Holding the price costs a little each hour."
                ) : (
                  "Paid hourly while you stay latched."
                )
              ) : pending < 0n ? (
                `${usd(-pending)} owed so far, settled from your account.`
              ) : (
                <>
                  <Figure value={Number(pending)} format={microUsd} animate="enter" className="font-semibold text-mint" /> earned so far.
                </>
              )}
            </p>
          </div>
          <div>
            <dt className="text-mint/70">Safety</dt>
            <dd className="mt-1 flex items-center gap-2.5">
              <SafetyDots level={summary.safety} label={atRisk ? `${safety.label}. ${atRisk}` : `${safety.label}.`} />
              <span className="font-display text-lg leading-tight font-medium text-white">{safety.label}</span>
            </dd>
            {atRisk && <p className="tabular mt-1 text-xs text-mint/70">{atRisk}</p>}
          </div>
        </dl>
        <button
          ref={unlatchButton}
          type="button"
          onClick={wallet.canSign ? openReview : wallet.reconnect}
          disabled={!wallet.ready || send.locked}
          className="press flex h-[50px] w-full items-center justify-center gap-2 rounded-full bg-mint text-[15.5px] font-semibold text-mint-ink hover:bg-[#dbf4e7] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Glyph className="size-[18px]">{GLYPHS.open}</Glyph>
          {wallet.canSign ? "Unlatch" : "Reconnect your wallet"}
        </button>
        <p className="tabular text-[12.5px] text-mint/70">
          {sol(plan.withdrawNowLamports, 3)} SOL back now
          {BigInt(plan.reserveLamports) > 0n ? `, about ${sol(plan.reserveLamports, 3)} SOL shortly after` : ""}. Same dollar value, minus fees.
        </p>
      </section>

      <Sheet open={step !== "position"} onClose={step === "review" && !send.busy ? closeReview : undefined} label={step === "done" ? "Unlatched" : "Review your unlatch"}>
        {step === "done" && send.state.status === "done" ? (
          <FlowStep key="done" label="Unlatched" className="grid justify-items-center pt-2 text-center">
            <DoneMark />
            <StepHeading className="tabular mt-4 text-[26px]!">
              Unlatched. {sol((sentPlan ?? plan).withdrawNowLamports)} SOL is back in your wallet.
            </StepHeading>
            {doneReserve && (
              <p className="tabular mt-1.5 text-sm leading-relaxed text-muted">
                {doneReserve.replace(/^a/, "A")} more comes back shortly after, once the last fee settles.
              </p>
            )}
            <p className="mt-3 text-sm text-forest">
              <SolscanLink signature={send.state.signature} />
            </p>
            <button type="button" onClick={moveOn} aria-busy={movingOn} className={`${primaryButton} mt-5 h-[50px] text-[15.5px]`}>
              {movingOn ? "Updating your account" : "Done"}
            </button>
            <FlowStatus text={movingOn ? "Updating your account" : null} />
          </FlowStep>
        ) : (
          <FlowStep key="review" label="Review your unlatch" onEscape={closeReview}>
            <StepHeading focusKey={send.busy ? "signing" : "review"} className="text-[24px]!">
              Review your unlatch
            </StepHeading>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Unlatch sends your SOL back to your wallet. From then on its dollar value moves with SOL again.
            </p>
            <div className="mt-4 flex items-baseline gap-2">
              <span className="tabular font-display text-[44px] leading-none font-medium tracking-[-0.035em]">{sol(plan.withdrawNowLamports, 3)}</span>
              <span className="text-[15px] text-muted">SOL back now</span>
            </div>
            <ReviewList className="mt-3.5">
              {reserve && <ReviewRow label="Shortly after" value={reserve} />}
              <ReviewRow label="Worth now" value={usdCompact(backValue)} />
              <ReviewRow label="Your latched value" value={usdCompact(summary.heldValueMicroUsd)} />
              <ReviewRow label="Fees" value={usd(summary.unlatch.quote.feeMicroUsd)} />
            </ReviewList>
            {reserve && <p className="tabular mt-1.5 text-xs leading-relaxed text-muted">The last part comes back once the last fee settles.</p>}
            <FlowStatus text={send.state.status === "working" ? send.state.label : null} />
            <SendNote state={send.state} done="Unlatched." />
            <div className="mt-4 grid gap-2">
              <button
                type="button"
                onClick={wallet.canSign ? unlatch : wallet.reconnect}
                disabled={!wallet.ready || send.locked}
                aria-busy={send.busy}
                className={`${primaryButton} h-[50px] text-[15.5px]`}
              >
                {send.state.status === "working" ? (
                  <>
                    <span aria-hidden="true" className="size-5 animate-spin rounded-full border-[2.5px] border-mint/30 border-t-mint motion-reduce:animate-none" />
                    {send.state.label}
                  </>
                ) : wallet.canSign ? (
                  "Confirm unlatch"
                ) : (
                  "Reconnect your wallet"
                )}
              </button>
              <button type="button" onClick={closeReview} disabled={send.busy} className={`${secondaryButton} h-11 bg-transparent text-[15px] font-semibold text-muted`}>
                Back
              </button>
            </div>
          </FlowStep>
        )}
      </Sheet>
    </>
  );
}

// Builds the card from the latched position. The image route checks value against amount times
// price, and held value is exactly that, so a card that fails to parse is simply not offered.
function shareCardOf(summary: Latched): ShareCard | null {
  const card = {
    lamports: BigInt(summary.shortLamports),
    priceMicroUsd: BigInt(summary.entryPriceMicroUsd),
    valueMicroUsd: BigInt(summary.heldValueMicroUsd),
  };
  return parseShareCard(new URL(shareImagePath(card), "http://local").searchParams) ? card : null;
}

function ShareActions({ summary }: { summary: Latched }) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (resetTimer.current) clearTimeout(resetTimer.current);
  }, []);
  const card = shareCardOf(summary);
  if (!card) return null;

  // Both actions share the card page, whose preview image is the card itself.
  const pageUrl = () => `${appOrigin(window.location.href)}${sharePagePath(card)}`;
  const postToX = () => {
    window.open(xIntentUrl(shareText(card), pageUrl()), "_blank", "noopener,noreferrer");
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(pageUrl());
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    // Restart the countdown on each click so an older timer cannot clear a newer label.
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setCopied("idle"), 2000);
  };

  const pill =
    "press h-9 rounded-full px-3.5 text-[13px] font-semibold";
  return (
    <div className="mt-3.5 flex flex-wrap items-center gap-2">
      <button type="button" onClick={postToX} className={`${pill} bg-ink text-paper hover:bg-ink-hover`}>
        Share on X
      </button>
      <button type="button" onClick={copyLink} className={`${pill} bg-paper text-ink shadow-pill hover:bg-card`}>
        {copied === "copied" ? "Link copied" : copied === "failed" ? "Could not copy" : "Copy link"}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied === "copied" ? "Link copied" : ""}
      </span>
    </div>
  );
}
