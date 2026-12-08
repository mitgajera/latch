"use client";

import { Figure, usdFormat } from "./figure";
import { GLYPHS, Glyph, Segmented, btnMint } from "./kit";
import { LatchChart } from "./latch-chart";
import { Sheet } from "./sheet";
import { ChartState } from "./state-panel";
import { reserveSol } from "./flow-copy";
import { DoneMark, FlowStatus, FlowStep, ReviewList, ReviewRow, SolscanLink, StepHeading, primaryButton, secondaryButton, useReturnFocus } from "./flow-steps";
import { SendNote, useSend } from "./use-send";
import { useWallet } from "./wallet";
import { api, type AccountSummary, type PartialUnlatch } from "@/lib/client/api";
import { hasPrice, multiple, sol, usd, usdCompact } from "@/lib/client/format";
import { buildPartialUnlatch, buildUnlatch } from "@/lib/client/unlatch";
import { useWide } from "@/lib/client/use-wide";
import { appOrigin, parseShareCard, shareImagePath, sharePagePath, shareText, xIntentUrl, type ShareCard } from "@/lib/share";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

// Phoenix trades SOL in steps of 0.01 SOL, so even the smallest share, a quarter, needs four of them.
const SMALLEST_SPLIT_LAMPORTS = 40_000_000n;

type Latched = Extract<AccountSummary, { status: "latched" }>;
// What was sent, for the done step: the SOL back now, any held back, and what stays latched after a partial.
type Sent = { backLamports: string; reserveLamports: string; stays: string | null };
const SHARES = [25, 50, 75, 100] as const;
type Share = (typeof SHARES)[number];

// The account refresh that moves the screen on waits for "Done", so the done step stays on screen.
const LATER = () => {};
const microUsd = usdFormat();

const SAFETY = {
  safe: "Very safe",
  watch: "Watch",
  danger: "At risk",
} as const;

type LatchedProps = { summary: Latched; priceMicroUsd: string };

type Range = "live" | "1w" | "1m";
const RANGES = [
  { value: "live", label: "Live" },
  { value: "1w", label: "1W" },
  { value: "1m", label: "1M" },
] as const;
const RANGE_FOOT: Record<Range, string> = { live: "Last 24 hours, live", "1w": "Last 7 days", "1m": "Last 30 days" };
const HISTORY_REFRESH_MS = 60_000;
const DAY_MS = 86_400_000;
const clock = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayClock = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

// "14:02" today, "Dec 3, 09:15" before that.
export function sinceText(at: number): string {
  return new Date(at).toDateString() === new Date().toDateString() ? clock.format(at) : dayClock.format(at);
}

function useRangeHistory(range: Range): [number, number][] | null {
  const [state, setState] = useState<{ range: Range; points: [number, number][] } | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .history(range === "1m" ? "30d" : "7d")
        .then((h) => {
          if (!alive) return;
          setState({ range, points: h.points.map(([t, p]): [number, number] => [t, Number(p) / 1e6]).filter(([, p]) => p > 0) });
        })
        .catch(() => {});
    load();
    const timer = setInterval(load, HISTORY_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [range]);
  return state?.range === range ? state.points : null;
}

// Market value against the held value over a chosen range, with drag-to-read. The live price closes
// the line, and the latch point sits where the latch landed when that is inside the range.
export function LatchedChartCard({ summary, priceMicroUsd, since }: LatchedProps & { since: number | null }) {
  const wide = useWide();
  const [range, setRange] = useState<Range>("live");
  const history = useRangeHistory(range);
  const shortSol = Number(summary.shortLamports) / 1e9;
  const held = Number(summary.heldValueMicroUsd) / 1e6;
  const points = useMemo(() => {
    if (!history) return null;
    const last = history[history.length - 1]?.[0] ?? 0;
    const kept = range === "live" ? history.filter(([t]) => t >= last - DAY_MS) : history;
    return [...kept, [last + 1, Number(priceMicroUsd) / 1e6] as [number, number]];
  }, [history, range, priceMicroUsd]);
  return (
    <section aria-label="Your value against the market" className="lift min-w-0 rounded-[24px] bg-paper pt-3.5 pb-2.5 shadow-card">
      <div className="flex items-center justify-between gap-2.5 px-3.5 text-[12px] text-muted">
        <span className="flex gap-3">
          <span className="inline-flex items-center gap-1.5">
            <i className="h-[3px] w-3 rounded-full bg-forest" />
            Protected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="h-0.5 w-3 rounded-full bg-chart-market" />
            Market
          </span>
        </span>
        <Segmented options={RANGES} value={range} onChange={setRange} label="Chart range" />
      </div>
      {(points?.length ?? 0) <= 1 ? (
        <ChartState kind={history === null ? "loading" : "empty"} className="mx-3.5 mt-1.5 h-[220px] lg:h-[330px]">
          {history === null ? "Loading SOL prices" : "The chart appears once SOL prices arrive from Phoenix. Your latched value holds either way."}
        </ChartState>
      ) : (
        <div className="mt-1.5">
          <LatchChart
            points={points ?? []}
            sol={shortSol}
            held={held}
            entryPrice={Number(summary.entryPriceMicroUsd) / 1e6}
            since={since}
            height={wide ? 330 : 220}
            rangeKey={range}
            heldPill={<Figure value={Number(summary.heldValueMicroUsd)} format={microUsd} animate="roll" cents="small" />}
            format={(v) => usd(BigInt(Math.round(v * 1e6)))}
            formatTime={(ms) => (range === "live" ? clock.format(ms) : dayClock.format(ms))}
            latchCaption={since === null ? null : `Latched ${sinceText(since)}`}
          />
        </div>
      )}
      <div className="flex justify-between gap-2.5 px-3.5 pt-1.5 text-[12px] text-muted">
        <span>{RANGE_FOOT[range]}</span>
        <span>Drag to read</span>
      </div>
    </section>
  );
}

// The forest card: the held value, what it earns, how safe it is, and Unlatch. Review and done
// open in a sheet over the page.
export function LatchedCard({
  summary,
  priceMicroUsd,
  onUnlatched,
  onHoldChange,
  since,
  autopilot,
}: LatchedProps & {
  onUnlatched: () => void;
  onHoldChange?: (holding: boolean) => void;
  since: number | null;
  autopilot: boolean;
}) {
  const wallet = useWallet();
  const send = useSend(LATER);
  const [reviewing, setReviewing] = useState(false);
  // The plan on screen when the user confirmed, for the done step.
  const [sent, setSent] = useState<Sent | null>(null);
  const [share, setShare] = useState<Share>(100);
  const partials = summary.unlatch.partials ?? [];
  const partial: PartialUnlatch | null = share === 100 ? null : (partials.find((p) => p.shareBps === String(share * 100)) ?? null);
  const unavailable = share !== 100 && partial === null;
  // The account read can trail the transaction, so say something while the screen catches up.
  const [movingOn, setMovingOn] = useState(false);
  const moveOn = () => {
    // After a partial unlatch the account is still latched, so this card stays: close the sheet here.
    if (sent?.stays) {
      send.reset();
      setReviewing(false);
      onUnlatched();
      return;
    }
    setMovingOn(true);
    onUnlatched();
  };

  const unlatch = () => {
    const authority = wallet.address;
    if (!authority) return;
    if (partial) {
      setSent({ backLamports: partial.withdrawLamports, reserveLamports: "0", stays: partial.remainingHeldValueMicroUsd });
      void send.run(async () => {
        const built = await buildPartialUnlatch(authority, partial);
        // The done step shows what this transaction sends back, which can differ a little from the review.
        if ("withdrawLamports" in built && built.withdrawLamports) {
          const back = built.withdrawLamports;
          setSent((was) => (was ? { ...was, backLamports: back } : was));
        }
        return built;
      });
      return;
    }
    if (unavailable) return;
    setSent({ backLamports: summary.unlatch.plan.withdrawNowLamports, reserveLamports: summary.unlatch.plan.reserveLamports, stays: null });
    void send.run((setLabel) => buildUnlatch(authority, wallet.signMessage, "There is nothing to unlatch.", setLabel));
  };
  const plan = summary.unlatch.plan;
  const backLamports = partial ? BigInt(partial.withdrawLamports) : BigInt(plan.withdrawNowLamports);
  const safety = SAFETY[summary.safety];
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
    setShare(100);
    setReviewing(true);
  };
  const closeReview = () => {
    if (send.busy) return;
    send.reset();
    setReviewing(false);
  };
  const reserve = partial ? null : reserveSol(plan.reserveLamports);
  const doneReserve = sent ? reserveSol(sent.reserveLamports) : null;
  const backValue = ((partial ? backLamports : backLamports + BigInt(plan.reserveLamports)) * BigInt(priceMicroUsd)) / 1_000_000_000n;
  const atRisk = hasPrice(summary.liquidationPriceMicroUsd)
    ? `Only at risk if SOL passes ${usd(summary.liquidationPriceMicroUsd, { cents: false })}, ${multiple(summary.liquidationPriceMicroUsd, priceMicroUsd)} today.`
    : null;
  const foot = autopilot ? "Autopilot is on. It can unlatch for you, never withdraw." : `${safety}. ${atRisk ?? "Unlatch any time, all of it in one tap."}`;

  return (
    <>
      <section
        aria-label="Your latch"
        className="forest-card relative isolate grid gap-3.5 overflow-hidden rounded-[24px] p-[18px] text-mint shadow-[0_0_0_1px_rgba(15,61,48,.2),0_30px_60px_-30px_rgba(15,61,48,.55)]"
      >
        <div className="flex items-center justify-between text-[13px]">
          <span className="inline-flex items-center gap-[7px] font-semibold">
            <Glyph>{GLYPHS.lock}</Glyph>
            Latched
          </span>
          <span className="tabular text-[color-mix(in_srgb,var(--color-mint)_72%,var(--color-forest))]">{since !== null ? `since ${sinceText(since)}` : `at ${usd(summary.entryPriceMicroUsd)} a SOL`}</span>
        </div>
        <div>
          <div className="font-display text-[46px] leading-none font-medium tracking-[-0.035em] text-white">
            <Figure value={Number(summary.heldValueMicroUsd)} format={microUsd} animate="roll" cents="small" />
          </div>
          <p className="mt-1.5 text-[13px] text-[color-mix(in_srgb,var(--color-mint)_72%,var(--color-forest))]">Locked in dollars, in your own Phoenix account</p>
        </div>
        <button
          ref={unlatchButton}
          type="button"
          onClick={wallet.canSign ? openReview : wallet.reconnect}
          disabled={!wallet.ready || send.locked}
          className={`${btnMint} w-full`}
        >
          <Glyph className="size-[18px]">{GLYPHS.open}</Glyph>
          {wallet.canSign ? "Unlatch" : "Reconnect your wallet"}
        </button>
        <p className="tabular text-[12.5px] text-[color-mix(in_srgb,var(--color-mint)_70%,var(--color-forest))]">{foot}</p>
      </section>

      <Sheet open={step !== "position"} onClose={step === "review" && !send.busy ? closeReview : undefined} label={step === "done" ? "Unlatched" : "Unlatch"}>
        {step === "done" && send.state.status === "done" ? (
          <FlowStep key="done" label="Unlatched" className="grid justify-items-center pt-2 text-center">
            <DoneMark />
            <StepHeading className="mt-4 text-[26px]!">{sent?.stays ? "Part unlatched" : "Unlatched"}</StepHeading>
            <p className="tabular mt-1.5 text-sm leading-relaxed text-muted">
              {sol(BigInt(sent?.backLamports ?? plan.withdrawNowLamports))} SOL is back in your wallet.
              {sent?.stays ? ` ${usdCompact(sent.stays)} stays latched.` : ""} Confirmed on Solana.
            </p>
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
          <FlowStep key="review" label="Unlatch" onEscape={closeReview}>
            <StepHeading focusKey={send.busy ? "signing" : "review"} className="text-[24px]!">
              Unlatch
            </StepHeading>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Your SOL goes back to your wallet and moves with the market again.{partials.length > 0 ? " You can unlatch part of it." : ""}
            </p>
            <div className="mt-[18px] mb-0.5 flex items-baseline gap-2">
              <Figure
                value={Number(backLamports)}
                format={(lamports) => sol(BigInt(Math.round(lamports)), 3)}
                animate="roll"
                className="font-display text-[44px] leading-none font-medium tracking-[-0.035em]"
              />
              <span className="text-[15px] text-muted">SOL back</span>
            </div>
            {partials.length === 0 && (
              <p className="mt-2 text-xs leading-relaxed text-muted">
                {BigInt(summary.shortLamports) < SMALLEST_SPLIT_LAMPORTS
                  ? `Unlatching part of it needs at least ${sol(SMALLEST_SPLIT_LAMPORTS, 2)} SOL latched, so this one comes back whole.`
                  : "Part of it cannot be split off safely right now, so it comes back whole."}
              </p>
            )}
            {partials.length > 0 && (
              <div className="mt-3">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={25}
                  value={share}
                  onChange={(event) => setShare(Math.max(25, Number(event.target.value)) as Share)}
                  disabled={send.busy}
                  aria-label="How much to unlatch"
                  aria-valuetext={share === 100 ? "All of it" : `${share}% of your latch`}
                  className="latch-range w-full"
                  style={{ "--p": `${share}%` } as CSSProperties}
                />
                {/* Pointer shortcuts only: the slider itself carries the value for keyboards and screen readers. */}
                <div aria-hidden="true" className="tabular mt-1 flex justify-between text-[12px] font-semibold text-muted">
                  <span>0</span>
                  {SHARES.map((stop) => (
                    <span
                      key={stop}
                      onClick={() => !send.busy && setShare(stop)}
                      className={`cursor-pointer rounded px-1 transition-colors hover:text-ink ${share === stop ? "text-ink" : ""}`}
                    >
                      {stop === 100 ? "All" : `${stop}%`}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <ReviewList className="mt-3.5">
              <ReviewRow label="Dollar value" value={usdCompact(backValue)} />
              {reserve && <ReviewRow label="Held back until settled" value={reserve} />}
              {partial ? (
                <ReviewRow label="Stays latched" value={usdCompact(partial.remainingHeldValueMicroUsd)} />
              ) : (
                <ReviewRow label="Your latched value" value={usdCompact(summary.heldValueMicroUsd)} />
              )}
              <ReviewRow label="Fee" value={usd(partial ? partial.feeMicroUsd : summary.unlatch.quote.feeMicroUsd)} />
            </ReviewList>
            {unavailable && (
              <p className="mt-1.5 text-xs leading-relaxed text-amber-ink">This share cannot be split off right now. Unlatch all of it, or pick another share.</p>
            )}
            {partial && (
              <p className="mt-1.5 text-xs leading-relaxed text-muted">The rest stays latched and just as safe as now. Any loss or fee on this part stays in your account to back it.</p>
            )}
            {reserve && <p className="tabular mt-1.5 text-xs leading-relaxed text-muted">The last part comes back once the last fee settles.</p>}
            <FlowStatus text={send.state.status === "working" ? send.state.label : null} />
            <SendNote state={send.state} done="Unlatched." />
            <div className="mt-4 grid gap-2">
              <button
                type="button"
                onClick={wallet.canSign ? unlatch : wallet.reconnect}
                disabled={!wallet.ready || send.locked || (wallet.canSign && unavailable)}
                aria-busy={send.busy}
                className={`${primaryButton} h-[50px] text-[15.5px]`}
              >
                {send.state.status === "working" ? (
                  <>
                    <span aria-hidden="true" className="size-5 animate-spin rounded-full border-[2.5px] border-mint/30 border-t-mint motion-reduce:animate-none" />
                    {send.state.label}
                  </>
                ) : wallet.canSign ? (
                  share === 100 ? "Unlatch all" : `Unlatch ${share}%`
                ) : (
                  "Reconnect your wallet"
                )}
              </button>
              <button type="button" onClick={closeReview} disabled={send.busy} className={`${secondaryButton} h-11 bg-transparent text-[15px] font-semibold text-muted`}>
                Not now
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

export function ShareActions({ summary }: { summary: Latched }) {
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
    <div className="flex flex-wrap items-center gap-2">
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
