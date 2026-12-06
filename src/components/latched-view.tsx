"use client";

import { EarningsGuard } from "./earnings-guard";
import { Figure, usdFormat } from "./figure";
import { FlatlineChart } from "./flatline-chart";
import { ChartState } from "./state-panel";
import { reserveSol } from "./flow-copy";
import { FlowStatus, FlowStep, ReviewList, ReviewRow, SolscanLink, StepHeading, primaryButton, secondaryButton, useReturnFocus } from "./flow-steps";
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
  const tone = level === "safe" ? "bg-forest" : "bg-amber-ink";
  return (
    <div role="img" aria-label={label} className="mt-4 grid w-fit grid-flow-col grid-cols-[repeat(10,0.625rem)] grid-rows-5 gap-[7px]">
      {Array.from({ length: total }, (_, i) => {
        const column = Math.floor(i / DOT_ROWS);
        return (
          <span
            key={i}
            style={{ transitionDelay: `${column * DOT_STAGGER_MS}ms` }}
            className={`size-2.5 rounded-full transition-[background-color,scale] duration-300 ease-out-expo starting:scale-50 starting:bg-line motion-reduce:transition-none ${i < filled ? tone : "bg-line"}`}
          />
        );
      })}
    </div>
  );
}

export function LatchedView({
  summary,
  pricesUsd,
  priceMicroUsd,
  onUnlatched,
  onHoldChange,
}: {
  summary: Latched;
  pricesUsd: number[];
  priceMicroUsd: string;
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
  const wide = useWide();
  const shortSol = Number(summary.shortLamports) / 1e9;
  const held = Number(summary.heldValueMicroUsd) / 1e6;
  // Stable between renders, so the chart only compares and morphs when the prices really change.
  const market = useMemo(() => pricesUsd.map((p) => p * shortSol), [pricesUsd, shortSol]);
  const marketNow = BigInt(summary.shortLamports) * BigInt(priceMicroUsd) / 1_000_000_000n;
  const diff = marketNow - BigInt(summary.heldValueMicroUsd);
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

  return (
    <div className="grid flex-1 grid-cols-1 gap-7 px-5 pt-8 pb-10 lg:grid-cols-[1fr_400px] lg:gap-x-10 lg:px-14 lg:pt-11">
      <div className="lg:col-start-1 lg:row-start-1">
        <h1 className="font-display text-[38px] leading-[1.02] font-medium tracking-[-0.04em] sm:text-[52px] lg:text-[64px] lg:leading-none">
          Your {sol(summary.shortLamports)} SOL is holding <Figure value={Number(summary.heldValueMicroUsd)} format={microUsd} animate="roll" cents="small" className="text-forest" />.
        </h1>
        <p className="tabular mt-3.5 text-base text-muted lg:text-[17px]">
          {diff === 0n
            ? "SOL is exactly where you latched it."
            : (
              <>
                Unlatched, it would be worth <Figure value={Number(marketNow)} format={microUsd} animate="roll" /> right now,{" "}
                <Figure value={Number(diff < 0n ? -diff : diff)} format={microUsd} animate="roll" /> {diff < 0n ? "less" : "more"}. Your value has not
                moved.
              </>
            )}
        </p>
        <ShareActions summary={summary} />
      </div>

      {market.length <= 1 ? (
        // The page does not say whether prices are still coming or failed to load, so this stays
        // calm and static rather than pulsing as if a load were always in progress.
        <ChartState kind="empty" className="h-[280px] lg:col-start-1 lg:row-start-2 lg:h-[500px]">
          The chart appears once SOL prices arrive from Phoenix. Your latched value holds either way.
        </ChartState>
      ) : (
        <div className="h-[280px] lg:col-start-1 lg:row-start-2 lg:h-[500px]">
          <FlatlineChart
            market={market}
            heldValue={held}
            latchIndex={0}
            heldLabel={`Your latched value ${usd(summary.heldValueMicroUsd)}`}
            marketLabel={`If not latched ${usd(marketNow)}`}
            heldPill={
              <>
                Your latched value <Figure value={Number(summary.heldValueMicroUsd)} format={microUsd} animate="roll" />
              </>
            }
            marketPill={
              <>
                If not latched <Figure value={Number(marketNow)} format={microUsd} animate="roll" />
              </>
            }
            height={wide ? 500 : 280}
          />
        </div>
      )}

      <aside className="row-start-2 self-start overflow-hidden rounded-[24px] shadow-hairline lg:col-start-2 lg:row-span-2 lg:row-start-1">
        {step === "done" && send.state.status === "done" ? (
          <FlowStep key="done" label="Unlatched" className="px-6 py-[22px]">
            <StepHeading className="tabular">
              Unlatched. {sol((sentPlan ?? plan).withdrawNowLamports)} SOL is back in your wallet.
            </StepHeading>
            {doneReserve && (
              <p className="tabular mt-1.5 text-sm leading-relaxed text-muted">
                {doneReserve.replace(/^a/, "A")} more comes back shortly after, once the last fee settles.
              </p>
            )}
            <p className="mt-3.5 text-sm text-forest">
              <SolscanLink signature={send.state.signature} />
            </p>
            <button type="button" onClick={moveOn} aria-busy={movingOn} className={`${primaryButton} mt-4 h-12 text-[15px]`}>
              {movingOn ? "Updating your account" : "Done"}
            </button>
            <FlowStatus text={movingOn ? "Updating your account" : null} />
          </FlowStep>
        ) : step === "review" ? (
          <FlowStep key="review" label="Review your unlatch" onEscape={closeReview} className="px-6 py-[22px]">
            <StepHeading focusKey={send.busy ? "signing" : "review"}>Review your unlatch</StepHeading>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Unlatch sends your SOL back to your wallet. From then on its dollar value moves with SOL again.
            </p>
            <ReviewList className="mt-3">
              <ReviewRow label="SOL back now" value={`${sol(plan.withdrawNowLamports, 3)} SOL`} />
              {reserve && <ReviewRow label="Shortly after" value={reserve} />}
              <ReviewRow label="Worth now" value={usdCompact(backValue)} />
              <ReviewRow label="Your latched value" value={usdCompact(summary.heldValueMicroUsd)} />
              <ReviewRow label="Fees" value={usd(summary.unlatch.quote.feeMicroUsd)} />
            </ReviewList>
            {reserve && <p className="tabular mt-1 text-xs leading-relaxed text-muted">The last part comes back once the last fee settles.</p>}
            <FlowStatus text={send.state.status === "working" ? send.state.label : null} />
            <SendNote state={send.state} done="Unlatched." />
            <div className="mt-3 grid gap-2.5">
              <button
                type="button"
                onClick={wallet.canSign ? unlatch : wallet.reconnect}
                disabled={!wallet.ready || send.locked}
                aria-busy={send.busy}
                className={`${primaryButton} h-12 text-[15px]`}
              >
                {send.state.status === "working" ? send.state.label : wallet.canSign ? "Confirm unlatch" : "Reconnect your wallet"}
              </button>
              <button type="button" onClick={closeReview} disabled={send.busy} className={`${secondaryButton} h-12 text-[15px]`}>
                Back
              </button>
            </div>
          </FlowStep>
        ) : (
          <>
          <section className="px-6 py-[22px]">
            <h3 className="text-[15px] font-medium text-muted">{costing ? "Costing" : "Earning"}</h3>
            <div
              className={`tabular mt-1 font-display text-4xl font-medium tracking-[-0.04em] ${costing ? "text-amber-ink" : "text-sky-ink"}`}
            >
              about <Figure value={Number(abs(summary.fundingPerDayMicroUsd))} format={microUsd} animate="roll" />
              <span className="text-xl"> a day</span>
            </div>
            <p className="tabular mt-1 text-sm text-muted">
              {usd(pending) === "$0.00"
                ? costing
                  ? "Right now holding the price costs a little each hour."
                  : "Paid hourly while you stay latched."
                : pending < 0n
                  ? `${usd(-pending)} owed so far, taken from your account when it settles.`
                  : (
                    <>
                      <Figure value={Number(pending)} format={microUsd} animate="enter" className="font-medium text-ink" /> earned so far, waiting to settle into your account.
                    </>
                  )}
            </p>
          </section>
          <section className="border-t border-line px-6 py-[22px]">
            <h3 className="text-[15px] font-medium text-muted">Safety</h3>
            <div className="mt-1 font-display text-4xl font-medium tracking-[-0.04em]">{safety.label}</div>
            {hasPrice(summary.liquidationPriceMicroUsd) && (
              <p className="tabular mt-1 text-sm text-muted">
                Only at risk if SOL passes {usd(summary.liquidationPriceMicroUsd, { cents: false })}, {multiple(summary.liquidationPriceMicroUsd, priceMicroUsd)} today.
              </p>
            )}
            <SafetyDots
              level={summary.safety}
              label={
                hasPrice(summary.liquidationPriceMicroUsd)
                  ? `${safety.label}. Only at risk if SOL passes ${usd(summary.liquidationPriceMicroUsd, { cents: false })}.`
                  : `${safety.label}.`
              }
            />
          </section>
          <EarningsGuard />
          <section className="border-t border-line px-6 py-[22px]">
            <h3 className="text-[15px] font-medium text-muted">Unlatch</h3>
            <p className="tabular mt-1 text-sm leading-relaxed text-muted">
              {sol(plan.withdrawNowLamports, 3)} SOL back now
              {BigInt(plan.reserveLamports) > 0n ? ` and about ${sol(plan.reserveLamports, 3)} SOL shortly after, once the last fee settles` : ""}. Same dollar
              value, minus fees.
            </p>
            <button
              ref={unlatchButton}
              type="button"
              onClick={wallet.canSign ? openReview : wallet.reconnect}
              disabled={!wallet.ready || send.locked}
              className={`${primaryButton} mt-3.5 h-12 text-[15px]`}
            >
              {wallet.canSign ? "Unlatch all" : "Reconnect your wallet"}
            </button>
          </section>
          </>
        )}
      </aside>
    </div>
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
    "h-10 rounded-full px-4 text-sm font-medium transition-[transform,background] duration-300 ease-out-expo active:scale-[.97]";
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2.5">
      <button type="button" onClick={postToX} className={`${pill} bg-forest text-paper hover:bg-forest-hover`}>
        Share on X
      </button>
      <button type="button" onClick={copyLink} className={`${pill} bg-card text-ink hover:bg-line`}>
        {copied === "copied" ? "Link copied" : copied === "failed" ? "Could not copy" : "Copy link"}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied === "copied" ? "Link copied" : ""}
      </span>
    </div>
  );
}
