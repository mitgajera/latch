"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { dailyLine, riskLine } from "./flow-copy";
import {
  DoneMark,
  FlowStatus,
  FlowStep,
  ReviewList,
  ReviewRow,
  SolscanLink,
  StepHeading,
  SuggestionRow,
  primaryButton,
  secondaryButton,
  useReturnFocus,
} from "./flow-steps";
import { Figure, usdFormat } from "./figure";
import { KeyIcon, ShieldIcon } from "./icons";
import { GLYPHS, Glyph, SlidingPill, useSlidingPill } from "./kit";
import { Sheet } from "./sheet";
import { SendNote, isUserRejection, useSend } from "./use-send";
import { useWallet } from "./wallet";
import { ApiError, api, quoteStillHolds, type LatchPreview, type StakingSummary } from "@/lib/client/api";
import {
  abs,
  hasPrice,
  lamportsToSolInput,
  lamportsToUsd,
  microToUsdInput,
  sol,
  solToLamports,
  usd,
  usdToLamports,
  usdToMicro,
} from "@/lib/client/format";
import { stepAmount } from "@/lib/client/amount-step";
import { countdown, upcomingEvents } from "@/lib/events/calendar";
import { unstakePlanFor } from "@/lib/client/staking";

const SAFETY_TEXT = { safe: "Very safe", watch: "Watch", danger: "At risk" } as const;
const STOPS = [25, 50, 75, 100];
// A drag that lands this close to a stop snaps onto it.
const SNAP = 3;
const FEE_BUFFER_LAMPORTS = 400_000n;
const QUOTE_REFRESH_MS = 15_000;
const SETUP_READ_DELAY_MS = 4_000;
const SETUP_GIVE_UP_MS = 15_000;
// Below this, 25% of the balance truncates to 0.00 SOL at two decimals.
const SHARE_MIN_LAMPORTS = 40_000_000n;
// After an unstake, the server reads the wallet balance as finalized, which trails the confirmation the
// wallet waits for by several seconds. The latch is asked for again until the SOL shows up.
const UNSTAKE_SETTLE_TRIES = 8;
const UNSTAKE_SETTLE_DELAY_MS = 3_000;
const UNSTAKED_NOTE = "Your staked SOL was swapped back and is in your wallet.";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// The account refresh that moves the screen to the latched view waits for "See your latch", so the
// done step stays on screen until the user moves on.
const LATER = () => {};
const microUsd = usdFormat();

type PreviewResult = { key: string; preview: LatchPreview | null; error: string | null };
type Unit = "sol" | "usd";
// After a unit switch the rewritten text keeps the exact lamports it came from, until the user edits it.
type Carried = { unit: Unit; text: string; lamports: bigint };

export function LatchCard({
  walletLamports,
  priceMicroUsd,
  slippageBps,
  onPreview,
  onLatched,
  onHoldChange,
  staking = null,
  onStakeChanged,
}: {
  walletLamports: bigint | null;
  priceMicroUsd: string | null;
  slippageBps: string | null;
  onPreview: (preview: LatchPreview | null, lamports: bigint | null) => void;
  onLatched: () => void;
  onHoldChange?: (holding: boolean) => void;
  // The wallet's staked SOL. When the wallet alone is short, the latch can unstake the rest first.
  staking?: StakingSummary | null;
  onStakeChanged?: () => void;
}) {
  const wallet = useWallet();
  const send = useSend(LATER);
  // The quote key the review was opened for. A new amount, wallet or quote round closes the review,
  // so it never reopens by itself once a fresh quote arrives.
  const [reviewKey, setReviewKey] = useState<string | null>(null);
  // The quote the signed transaction was built from, for the done step.
  const [signed, setSigned] = useState<LatchPreview | null>(null);
  const [amount, setAmount] = useState("5");
  const [unit, setUnit] = useState<Unit>("sol");
  const unitGroup = useSlidingPill<HTMLDivElement>(unit);
  const [carried, setCarried] = useState<Carried | null>(null);
  const price = hasPrice(priceMicroUsd) ? BigInt(priceMicroUsd) : null;
  const [result, setResult] = useState<PreviewResult | null>(null);
  // Bumped after setup so the quote reloads and stops asking for setup. Phoenix can trail the
  // confirmed transaction slightly, so it reloads once more a few seconds later.
  const [quoteRound, setQuoteRound] = useState(0);
  const setupReread = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const afterSetup = useCallback(() => {
    setQuoteRound((n) => n + 1);
    clearTimeout(setupReread.current);
    setupReread.current = setTimeout(() => setQuoteRound((n) => n + 1), SETUP_READ_DELAY_MS);
    onLatched();
  }, [onLatched]);
  useEffect(() => () => clearTimeout(setupReread.current), []);
  const setup = useSend(afterSetup);
  const setupDone = setup.state.status === "done";
  const resetSetup = setup.reset;

  // Editing the amount after a confirmed latch is a deliberate new latch, so it unlocks the button.
  const changeAmount = (next: string, pinned: Carried | null = null) => {
    setAmount(next);
    setCarried(pinned);
    if (send.state.status === "done") send.reset();
  };

  const usdMicro = unit === "usd" ? usdToMicro(amount) : null;
  const parsed =
    unit === "usd" ? (usdMicro !== null && price ? usdToLamports(usdMicro, price) : null) : solToLamports(amount);
  const lamports = carried && carried.unit === unit && carried.text === amount ? carried.lamports : parsed;
  const valid = lamports !== null && lamports > 0n;
  const key = valid ? `${lamports}:${wallet.address ?? ""}:${quoteRound}` : null;
  const current = key && result?.key === key ? result : null;
  const preview = current?.preview ?? null;
  const loading = valid && !current;
  const invalidText =
    unit === "sol"
      ? "Enter an amount like 2.5"
      : price
        ? "Enter dollars like 500"
        : "The SOL price is not loaded yet, so dollars cannot be worked out.";
  const error = valid ? (current?.error ?? null) : amount.trim() ? invalidText : null;
  const usable =
    walletLamports === null ? null : walletLamports > FEE_BUFFER_LAMPORTS ? walletLamports - FEE_BUFFER_LAMPORTS : 0n;
  const overBalance = valid && usable !== null && lamports > usable;
  // Staked SOL to unstake first when the wallet alone cannot cover the latch, or null when it can (or
  // when no single holding would be enough).
  const fromStake =
    overBalance && staking && walletLamports !== null && lamports
      ? unstakePlanFor(lamports + FEE_BUFFER_LAMPORTS - walletLamports, staking)
      : null;
  const unstakeFirst = fromStake !== null && fromStake.atoms > 0n;
  const sharePercent = usable && valid && lamports ? Number(lamports >= usable ? 100n : (lamports * 100n) / usable) : 0;
  const shortOfWallet = overBalance && !unstakeFirst;

  // The arrow keys step the amount: 0.1 SOL or $1, ten times that with shift. The new value slides in
  // from the direction of the step, like the app's other changing figures.
  const amountInput = useRef<HTMLInputElement>(null);
  const nudge = (direction: 1 | -1, large: boolean) => {
    const next = stepAmount(amount, unit, direction, large);
    if (next === amount) return;
    if (unit === "usd") typeDollars(next);
    else changeAmount(next);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      amountInput.current?.animate(
        [
          { transform: `translateY(${direction === 1 ? "0.35em" : "-0.35em"})`, opacity: 0.35 },
          { transform: "translateY(0)", opacity: 1 },
        ],
        { duration: 200, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    }
  };

  // Switching units rewrites the text in the other unit and keeps the same lamports underneath.
  const switchUnit = (next: Unit) => {
    if (next === unit || (next === "usd" && !price)) return;
    setUnit(next);
    if (!valid || !lamports) {
      // Text that was not an amount in one unit should not quietly become one in the other.
      setAmount("");
      setCarried(null);
      return;
    }
    const text = next === "usd" && price ? microToUsdInput(lamportsToUsd(lamports, price)) : lamportsToSolInput(lamports);
    setAmount(text);
    setCarried({ unit: next, text, lamports });
  };
  // Typed dollars are converted once, at the price of that moment. Otherwise every market refresh
  // would change the lamports, drop the quote and briefly disable Latch. The quote panel still shows
  // the live dollar value.
  const typeDollars = (text: string) => {
    const micro = usdToMicro(text);
    const pinned = micro !== null && price ? usdToLamports(micro, price) : null;
    changeAmount(text, pinned === null ? null : { unit: "usd", text, lamports: pinned });
  };

  // In dollars a share keeps its own lamports, so a later price move cannot push it past the balance.
  const fillShare = (shareLamports: bigint) => {
    if (unit === "usd" && price) {
      const text = microToUsdInput(lamportsToUsd(shareLamports, price));
      changeAmount(text, { unit, text, lamports: shareLamports });
    } else {
      changeAmount(sol(shareLamports, 2).replaceAll(",", ""));
    }
  };

  useEffect(() => {
    if (!key || lamports === null) return;
    const controller = new AbortController();
    const load = () =>
      api
        .preview(lamports, wallet.address, controller.signal)
        .then((value) => setResult({ key, preview: value, error: null }))
        .catch((reason: unknown) => {
          if (controller.signal.aborted) return;
          const error = reason instanceof ApiError ? reason.message : "Could not reach Phoenix. Try again.";
          // A failed refresh keeps the last good quote on screen.
          setResult((prev) => (prev?.key === key && prev.preview ? prev : { key, preview: null, error }));
        });
    const timer = setTimeout(load, 350);
    const refresh = setInterval(load, QUOTE_REFRESH_MS);
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearInterval(refresh);
    };
  }, [key, lamports, wallet.address]);

  useEffect(() => {
    if (loading) return;
    onPreview(preview, preview ? BigInt(preview.quote.hedgedLamports) : null);
  }, [loading, preview, onPreview]);

  const quote = preview?.quote;
  // For display only: while a new quote loads, the last one stays on screen (dimmed), so the figures
  // count from it to the new values instead of blanking. Every decision still uses `preview`.
  const [lastPreview, setLastPreview] = useState<LatchPreview | null>(null);
  if (preview && preview !== lastPreview) setLastPreview(preview);
  // A cleared or invalid amount forgets it, so the next amount never opens on an unrelated quote.
  if (!valid && lastPreview) setLastPreview(null);
  const shownPreview = preview ?? (loading ? lastPreview : null);
  const shownQuote = shownPreview?.quote;
  const slippage = slippageBps ? `${Number(slippageBps) / 100}%` : "0.5%";

  const signedOut = !wallet.address;
  const disconnected = Boolean(wallet.address) && !wallet.canSign;
  const needsSetup = Boolean(wallet.canSign && preview?.needsOnboarding);

  // Phoenix can answer with a signature for a setup that never lands. If the account is still missing
  // after a while, offer setup again instead of leaving the button stuck on "Finishing setup".
  useEffect(() => {
    if (!setupDone || !needsSetup) return;
    const timer = setTimeout(resetSetup, SETUP_GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [setupDone, needsSetup, resetSetup]);
  let action = "Sign in to latch";
  if (!wallet.configured) action = "Wallet sign-in is not configured";
  else if (!wallet.ready) action = "Loading your wallet";
  else if (disconnected) action = "Reconnect your wallet";
  else if (send.state.status === "done") action = "Latched";
  else if (needsSetup) action = setup.state.status === "done" ? "Finishing setup" : "Set up your Phoenix account";
  else if (!signedOut && shortOfWallet) action = "More than your wallet holds";
  else if (!signedOut && !quote) action = loading ? "Getting your quote" : "Enter an amount to latch";
  const canLatch = Boolean(
    wallet.canSign && quote && lamports && !needsSetup && !setup.busy && !shortOfWallet && !loading && !send.locked,
  );

  const latch = () => {
    const authority = wallet.address;
    if (!authority || !lamports || !quote || !key) return;
    const shown = quote;
    const unstakeFrom = unstakeFirst ? fromStake : null;
    // The SOL the wallet is short of for this latch, which the unstake must bring in even at its worst.
    const shortfall = walletLamports !== null ? lamports + FEE_BUFFER_LAMPORTS - walletLamports : null;
    void send.run(async (setLabel) => {
      // Unstake and latch: two approvals in sequence. The unstake must land before the latch is built.
      let unstaked = false;
      if (unstakeFrom) {
        if (!wallet.canSign) return { reason: "Sign in to continue. Nothing was sent." };
        setLabel("Preparing the unstake");
        const swap = await api.stakeTransaction(authority, "unstake", unstakeFrom.token, unstakeFrom.atoms);
        // A consistency check of what the server says it built, so the latch cannot fail after the unstake
        // has already landed.
        if (
          swap.token !== unstakeFrom.token ||
          swap.direction !== "unstake" ||
          swap.amountIn !== unstakeFrom.atoms.toString() ||
          shortfall === null ||
          BigInt(swap.minOutLamports) < shortfall
        ) {
          return { reason: "The unstake would not bring in enough SOL for this latch right now. Nothing was sent. Try a smaller amount." };
        }
        setLabel("Confirm the unstake in your wallet");
        try {
          await wallet.signAndSend(swap.transaction);
        } catch (error) {
          if (isUserRejection(error)) return { reason: "You cancelled. Nothing was sent." };
          onStakeChanged?.();
          return { reason: "We could not confirm the unstake went through. Check your wallet's activity before trying again." };
        }
        unstaked = true;
        onStakeChanged?.();
        setLabel("Preparing your latch");
      }
      const askLatch = async () => {
        for (let attempt = 1; ; attempt += 1) {
          try {
            return await api.latchTransaction(authority, lamports);
          } catch (error) {
            // Only the wallet balance check is waited out: right after an unstake it can trail. Any other
            // refusal is shown at once.
            const settling =
              unstaked && error instanceof ApiError && error.status === 422 && /in your wallet for network fees/.test(error.message) && attempt < UNSTAKE_SETTLE_TRIES;
            if (!settling) throw error;
            setLabel("Waiting for your SOL to arrive");
            await wait(UNSTAKE_SETTLE_DELAY_MS);
          }
        }
      };
      let built;
      try {
        built = await askLatch();
      } catch (error) {
        if (!unstaked) throw error;
        const why = error instanceof ApiError ? error.message : "Latch could not prepare the latch.";
        return { reason: `${UNSTAKED_NOTE} The latch did not go through: ${why} Press Latch to try again.` };
      }
      if (built.step === "onboard") {
        setQuoteRound((n) => n + 1);
        setReviewKey(null);
        return { reason: `${unstaked ? `${UNSTAKED_NOTE} ` : ""}This wallet needs a one-time Phoenix setup first.` };
      }
      if (!quoteStillHolds(shown, built.preview.quote)) {
        setResult({ key, preview: built.preview, error: null });
        return { reason: `${unstaked ? `${UNSTAKED_NOTE} ` : ""}The price moved. Check the new amount you lock, then confirm again.` };
      }
      setSigned(built.preview);
      return { transaction: built.transaction, note: unstaked ? UNSTAKED_NOTE : undefined };
    });
  };

  const setUp = () => {
    const authority = wallet.address;
    if (!authority) return;
    // Clear a stale latch message (such as "needs a one-time Phoenix setup first") so setup's own
    // result is the one on screen.
    send.reset();
    setReviewKey(null);
    void setup.run(async () => {
      const built = await api.onboardTransaction(authority);
      if (built.step === "ready") {
        afterSetup();
        return { reason: "Your Phoenix account is already set up." };
      }
      return {
        transaction: built.transaction,
        submit: async (signed) => (await api.submitOnboarding(authority, signed)).signature,
      };
    });
  };

  const openReview = () => {
    send.reset();
    setReviewKey(key);
  };
  const closeReview = () => {
    if (send.busy) return;
    send.reset();
    setReviewKey(null);
  };
  const onAction = signedOut ? wallet.login : disconnected ? wallet.reconnect : needsSetup ? setUp : openReview;
  const actionEnabled =
    wallet.configured &&
    wallet.ready &&
    (signedOut || disconnected || (needsSetup ? !setup.locked && !send.locked : canLatch));

  const reviewing = reviewKey !== null && reviewKey === key;
  const step = send.state.status === "done" ? "done" : reviewing && quote && !needsSetup ? "review" : "amount";
  const actionButton = useReturnFocus<HTMLButtonElement>(step === "review");
  // While the done step is up, the page holds its background account refresh so this screen stays.
  const showingDone = step === "done";
  useEffect(() => {
    onHoldChange?.(showingDone);
  }, [showingDone, onHoldChange]);
  useEffect(() => () => onHoldChange?.(false), [onHoldChange]);

  return (
    <aside className="min-w-0 rounded-[24px] bg-paper p-[18px] shadow-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-[22px] font-medium tracking-[-0.03em]">Latch</h2>
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted">
          <Glyph className="size-4">{GLYPHS.open}</Glyph>
          Free
        </span>
      </div>

      <Sheet
        open={step !== "amount"}
        onClose={step === "review" && !send.busy ? closeReview : undefined}
        label={step === "done" ? "Latched" : "Latch your SOL"}
      >
      {step === "done" && send.state.status === "done" ? (
        <LatchDone
          key="done"
          preview={signed ?? preview}
          signature={send.state.signature}
          onContinue={onLatched}
        />
      ) : preview && quote ? (
        <FlowStep key="review" label="Latch your SOL" onEscape={closeReview} >
          <StepHeading focusKey={send.busy ? "signing" : "review"} className="text-[24px]!">
            Latch your SOL
          </StepHeading>
          <p className="mt-1 text-sm leading-relaxed text-muted">Holds its dollar value in your own Phoenix account. Unlatch any time.</p>
          <div className="mt-[18px] mb-0.5 flex items-baseline gap-2">
            <span className="tabular font-display text-[44px] leading-none font-medium tracking-[-0.035em]">
              <Figure value={Number(quote.lockedValueMicroUsd)} format={microUsd} cents="small" />
            </span>
            <span className="tabular text-[15px] text-muted">{sol(quote.depositLamports)} SOL, at least</span>
          </div>
          <ReviewList className="mt-3.5">
            <ReviewRow label="Worst price per SOL" value={`${usd(quote.worstPriceMicroUsd)}, within ${slippage}`} />
            <ReviewRow label="Fee" value={usd(quote.feeMicroUsd)} />
            <ReviewRow label={dailyLine(preview.fundingPerDayMicroUsd).label} value={dailyLine(preview.fundingPerDayMicroUsd).value} />
            <ReviewRow label="At risk" value={riskLine(preview.liquidationPriceMicroUsd, SAFETY_TEXT[preview.safety])} />
            {unstakeFirst && walletLamports !== null && lamports !== null && (
              <ReviewRow label={`From your ${fromStake?.symbol ?? "staked SOL"}`} value={`about ${sol(lamports + FEE_BUFFER_LAMPORTS - walletLamports, 3)} SOL`} />
            )}
          </ReviewList>
          {unstakeFirst && (
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Your wallet does not hold enough SOL, so Latch first swaps some of your staked SOL back to SOL. You approve twice: the unstake, then the latch.
            </p>
          )}
          <FlowStatus text={send.state.status === "working" ? send.state.label : null} />
          <SendNote state={send.state} done="Latched." />
          <div className="mt-4 grid gap-2">
            <button
              type="button"
              onClick={disconnected ? wallet.reconnect : latch}
              disabled={!(disconnected || canLatch)}
              aria-busy={send.busy}
              className={`${primaryButton} h-[52px] text-base`}
            >
              {send.state.status === "working" && (
                <span aria-hidden="true" className="size-5 animate-spin rounded-full border-[2.5px] border-mint/30 border-t-mint motion-reduce:animate-none" />
              )}
              {send.state.status === "working"
                ? send.state.label
                : disconnected
                  ? "Reconnect your wallet"
                  : canLatch
                    ? unstakeFirst
                      ? "Unstake and latch"
                      : `Latch ${usd(quote.lockedValueMicroUsd)}`
                    : action}
            </button>
            <button type="button" onClick={closeReview} disabled={send.busy} className={`${secondaryButton} h-11 bg-transparent text-[15px] font-semibold text-muted`}>
              Not now
            </button>
          </div>
        </FlowStep>
      ) : null}
      </Sheet>

        <>
        <div className="mt-3.5 rounded-[18px] bg-card px-[18px] py-4 transition-shadow duration-200 has-[input:focus]:bg-paper has-[input:focus]:shadow-[0_0_0_1px_var(--color-forest),0_0_0_4px_rgba(15,61,48,.08)] has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-forest">
          <label htmlFor="latch-amount" className="sr-only">
            {unit === "usd" ? "Amount to latch, in dollars" : "Amount of SOL to latch"}
          </label>
          <div className="flex items-baseline gap-1.5">
            {unit === "usd" && (
              <span className="font-display text-[40px] font-medium tracking-[-0.04em] text-muted sm:text-[46px]" aria-hidden>
                $
              </span>
            )}
            <input
              ref={amountInput}
              id="latch-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) =>
                unit === "usd" ? typeDollars(event.target.value.replace(/^\s*\$/, "")) : changeAmount(event.target.value.replace(",", "."))
              }
              onKeyDown={(event) => {
                if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                event.preventDefault();
                nudge(event.key === "ArrowUp" ? 1 : -1, event.shiftKey);
              }}
              style={{ width: `${Math.min(Math.max(amount.length, 1), 9) + 0.4}ch` }}
              className="tabular bg-transparent font-display text-[40px] font-medium sm:text-[46px] tracking-[-0.04em] outline-none"
              aria-invalid={Boolean(error) || overBalance}
              aria-describedby="latch-amount-note"
            />
            {unit === "sol" && <span className="text-lg text-muted">SOL</span>}
          </div>
          <div className="mt-1 flex min-h-[34px] items-center justify-between gap-3">
            <p id="latch-amount-note" className="tabular min-w-0 text-[13px] text-muted">
              {unit === "usd" && valid ? `about ${sol(lamports, lamports < 10_000_000n ? 4 : 2)} SOL. ` : null}
              {walletLamports !== null ? (
                <span className={shortOfWallet ? "font-medium text-amber-ink" : undefined}>You have {sol(walletLamports)} SOL</span>
              ) : unit === "sol" && !price ? (
                "Dollar entry opens once the live SOL price loads."
              ) : null}
            </p>
            <div ref={unitGroup} role="group" aria-label="Enter the amount in" className="relative isolate flex shrink-0 rounded-full bg-card p-[3px]">
              <SlidingPill />
              {(["sol", "usd"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => switchUnit(option)}
                  aria-pressed={unit === option}
                  disabled={option === "usd" && !price}
                  aria-describedby={option === "usd" && !price ? "latch-amount-note" : undefined}
                  className="h-7 rounded-full px-2.5 text-[12px] font-semibold text-muted transition-colors duration-250 hover:text-ink aria-pressed:text-ink disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:text-muted"
                >
                  {option === "sol" ? "SOL" : "USD"}
                </button>
              ))}
            </div>
          </div>
          {usable !== null && usable >= SHARE_MIN_LAMPORTS && (
            <div className="mt-3">
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={sharePercent}
                onChange={(event) => {
                  const raw = Number(event.target.value);
                  const snapped = STOPS.find((stop) => Math.abs(stop - raw) <= SNAP) ?? raw;
                  fillShare((usable * BigInt(snapped)) / 100n);
                }}
                aria-label="How much to latch"
                aria-valuetext={sharePercent === 100 ? "All of it" : `${sharePercent}% of your SOL`}
                className="latch-range w-full"
                style={{ "--p": `${sharePercent}%` } as CSSProperties}
              />
              <div aria-hidden="true" className="tabular mt-1 flex justify-between text-[12px] font-semibold text-muted">
                <span>0</span>
                {STOPS.map((stop) => (
                  <button
                    key={stop}
                    type="button"
                    tabIndex={-1}
                    onClick={() => fillShare((usable * BigInt(stop)) / 100n)}
                    className={`rounded px-1 transition-colors hover:text-ink ${sharePercent === stop ? "text-ink" : ""}`}
                  >
                    {stop === 100 ? "All" : `${stop}%`}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* The quote as line items on hairlines, Wise-style: the figures carry it, not a coloured box. */}
        <dl
          aria-live="polite"
          className={`tabular mt-4 text-sm transition-opacity duration-200 motion-reduce:transition-none ${loading && shownPreview ? "opacity-60" : ""}`}
        >
          <div className="flex items-start justify-between gap-4 py-3 text-muted">
            <dt className="min-w-0">
              Locks at least
              <span className={`mt-0.5 block text-[12px] leading-snug ${!loading && !shownQuote && error ? "text-amber-ink" : ""}`}>
                {loading
                  ? "Getting your quote from Phoenix"
                  : shownQuote
                    ? `At ${usd(shownQuote.worstPriceMicroUsd)} per SOL worst case, within ${slippage}`
                    : (error ?? "Enter an amount to see your lock")}
              </span>
            </dt>
            <dd className="font-display text-[22px] leading-none font-medium tracking-[-0.03em] text-forest">
              {shownQuote ? <Figure value={Number(shownQuote.lockedValueMicroUsd)} format={microUsd} animate="roll" cents="small" /> : "‒"}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-t border-line py-[11px] text-muted">
            <dt>Fee</dt>
            <dd className="font-medium text-ink">{shownQuote ? <Figure value={Number(shownQuote.feeMicroUsd)} format={microUsd} /> : "‒"}</dd>
          </div>
          <div className="flex justify-between gap-4 border-t border-line py-[11px] text-muted">
            <dt>{shownPreview && BigInt(shownPreview.fundingPerDayMicroUsd) < 0n ? "Costs now" : "Earns now"}</dt>
            <dd className="text-right font-medium text-ink">
              {shownPreview ? (
                <>
                  about <Figure value={Number(abs(shownPreview.fundingPerDayMicroUsd))} format={microUsd} /> a day
                </>
              ) : (
                "‒"
              )}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-t border-line py-[11px] text-muted">
            <dt>Safety</dt>
            <dd className="text-right font-medium text-ink">
              {shownPreview
                ? hasPrice(shownPreview.liquidationPriceMicroUsd)
                  ? `${SAFETY_TEXT[shownPreview.safety]} until SOL passes ${usd(shownPreview.liquidationPriceMicroUsd, { cents: false })}`
                  : SAFETY_TEXT[shownPreview.safety]
                : "‒"}
            </dd>
          </div>
          {preview?.needsOnboarding && wallet.address && (
            <div className="flex justify-between gap-4 border-t border-line py-[11px] text-muted">
              <dt>First time</dt>
              <dd className="text-right font-medium text-ink">One-time Phoenix account setup</dd>
            </div>
          )}
        </dl>

        <button
          ref={actionButton}
          type="button"
          onClick={onAction}
          disabled={!actionEnabled}
          aria-busy={send.busy || setup.busy}
          className={`${primaryButton} mt-4 h-[52px] text-base`}
        >
          {(send.state.status === "working" || setup.state.status === "working") && (
            <span aria-hidden="true" className="size-5 animate-spin rounded-full border-[2.5px] border-mint/30 border-t-mint motion-reduce:animate-none" />
          )}
          {send.state.status === "working"
            ? send.state.label
            : setup.state.status === "working"
              ? setup.state.label
              : canLatch && quote
                ? unstakeFirst
                  ? `Unstake and latch ${sol(quote.depositLamports)} SOL`
                  : `Latch ${sol(quote.depositLamports)} SOL`
                : action}
          {canLatch && send.state.status !== "working" && <Glyph className="size-[18px]">{GLYPHS.lock}</Glyph>}
        </button>
        {send.state.status === "idle" && (
          <SendNote state={setup.state} done="Your Phoenix account is ready. Now press Latch." />
        )}
        <SendNote state={send.state} done="Latched." />
        </>
      <div className="mt-3.5 flex justify-center gap-[18px] text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <KeyIcon className="size-3.5" />
          Your own account
        </span>
        <span className="inline-flex items-center gap-1.5">
          <ShieldIcon className="size-3.5" />
          Built on Phoenix
        </span>
      </div>
    </aside>
  );
}

const eventDay = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" });

function LatchDone({
  preview,
  signature,
  onContinue,
}: {
  preview: LatchPreview | null;
  signature: string;
  onContinue: () => void;
}) {
  const quote = preview?.quote;
  const costing = preview ? BigInt(preview.fundingPerDayMicroUsd) < 0n : false;
  // Read once when the step opens, so the suggestion does not change under the user's finger.
  const [next] = useState(() => upcomingEvents(Date.now(), 1)[0] ?? null);
  const [now] = useState(() => Date.now());
  const router = useRouter();
  // The account read can trail the transaction, so say something while the screen catches up.
  const [moving, setMoving] = useState(false);
  const moveOn = () => {
    setMoving(true);
    onContinue();
  };
  // Opens the latched view behind the sheet, then takes the user to Protect.
  const protect = () => {
    moveOn();
    router.push("/app/protect");
  };
  return (
    <div>
      <FlowStep label="Latched" className="grid justify-items-center pt-2 text-center">
        <DoneMark />
        <StepHeading className="tabular mt-4 text-[34px]! leading-[1.05] tracking-[-0.04em]!">
          {quote ? (
            <>
              <Figure value={Number(quote.lockedValueMicroUsd)} format={microUsd} cents="small" /> latched
            </>
          ) : (
            "Latched"
          )}
        </StepHeading>
        <p className="mt-2 text-[15px] text-muted">
          {costing ? "Holding its dollar value from now." : "Earning from now, paid hourly."}
        </p>
        <p className="mt-3 text-sm text-forest">
          <SolscanLink signature={signature} />
        </p>
        {next && (
          <SuggestionRow
            className="mt-6"
            icon={<ShieldIcon className="size-[18px]" />}
            title={`Protect it through the ${next.title}`}
            detail={`${eventDay.format(next.at)}, ${countdown(next.at, now)}`}
            onClick={protect}
          />
        )}
        <button
          type="button"
          onClick={moveOn}
          aria-busy={moving}
          className={`${primaryButton} ${next ? "mt-3" : "mt-6"} h-[52px] text-base`}
        >
          {moving ? "Opening your latch" : "Done"}
        </button>
        <FlowStatus text={moving ? "Opening your latch" : null} />
      </FlowStep>
    </div>
  );
}
