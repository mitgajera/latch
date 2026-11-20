"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowIcon, KeyIcon, ShieldIcon } from "./icons";
import { SendNote, useSend } from "./use-send";
import { useWallet } from "./wallet";
import { ApiError, api, quoteStillHolds, type LatchPreview } from "@/lib/client/api";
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

const SAFETY_TEXT = { safe: "Very safe", watch: "Watch", danger: "At risk" } as const;
const SHARES = [25n, 50n, 75n, 100n];
const FEE_BUFFER_LAMPORTS = 400_000n;
const QUOTE_REFRESH_MS = 15_000;
const SETUP_READ_DELAY_MS = 4_000;
const SETUP_GIVE_UP_MS = 15_000;
// Below this, 25% of the balance truncates to 0.00 SOL at two decimals.
const SHARE_MIN_LAMPORTS = 40_000_000n;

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
}: {
  walletLamports: bigint | null;
  priceMicroUsd: string | null;
  slippageBps: string | null;
  onPreview: (preview: LatchPreview | null, lamports: bigint | null) => void;
  onLatched: () => void;
}) {
  const wallet = useWallet();
  const send = useSend(onLatched);
  const [amount, setAmount] = useState("5");
  const [unit, setUnit] = useState<Unit>("sol");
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
  else if (!signedOut && overBalance) action = "More than your wallet holds";
  else if (!signedOut && !quote) action = loading ? "Getting your quote" : "Enter an amount to latch";
  const canLatch = Boolean(
    wallet.canSign && quote && lamports && !needsSetup && !setup.busy && !overBalance && !loading && !send.locked,
  );

  const latch = () => {
    const authority = wallet.address;
    if (!authority || !lamports || !quote || !key) return;
    const shown = quote;
    void send.run(async () => {
      const built = await api.latchTransaction(authority, lamports);
      if (built.step === "onboard") {
        setQuoteRound((n) => n + 1);
        return { reason: "This wallet needs a one-time Phoenix setup first." };
      }
      if (!quoteStillHolds(shown, built.preview.quote)) {
        setResult({ key, preview: built.preview, error: null });
        return { reason: "The price moved. Check the new amount you lock, then press Latch again." };
      }
      return { transaction: built.transaction };
    });
  };

  const setUp = () => {
    const authority = wallet.address;
    if (!authority) return;
    // Clear a stale latch message (such as "needs a one-time Phoenix setup first") so setup's own
    // result is the one on screen.
    send.reset();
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

  const onAction = signedOut ? wallet.login : disconnected ? wallet.reconnect : needsSetup ? setUp : latch;
  const actionEnabled =
    wallet.configured &&
    wallet.ready &&
    (signedOut || disconnected || (needsSetup ? !setup.locked && !send.locked : canLatch));

  return (
    <aside className="rounded-[24px] bg-paper p-5 shadow-[0_0_0_1px_var(--color-line),0_30px_60px_-36px_rgba(11,11,10,.35)] sm:rounded-[28px] sm:p-[26px]">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-[22px] font-medium tracking-[-0.03em]">Latch</h2>
        {walletLamports !== null && (
          <span className="tabular rounded-full bg-card px-3 py-1 text-[13px] font-medium text-muted">{sol(walletLamports)} SOL in wallet</span>
        )}
      </div>

      <div className="mt-[18px] rounded-[18px] bg-card px-[18px] py-4 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-forest">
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
            id="latch-amount"
            inputMode="decimal"
            value={amount}
            onChange={(event) =>
              unit === "usd" ? typeDollars(event.target.value.replace(/^\s*\$/, "")) : changeAmount(event.target.value.replace(",", "."))
            }
            style={{ width: `${Math.min(Math.max(amount.length, 1), 9) + 0.4}ch` }}
            className="tabular bg-transparent font-display text-[40px] font-medium sm:text-[46px] tracking-[-0.04em] outline-none"
            aria-invalid={Boolean(error) || overBalance}
            aria-describedby="latch-amount-note"
          />
          {unit === "sol" && <span className="text-lg text-muted">SOL</span>}
        </div>
        <div className="mt-1 flex min-h-[34px] items-center justify-between gap-3">
          <p id="latch-amount-note" className="tabular min-w-0 text-[13px] text-muted">
            {unit === "usd"
              ? valid
                ? `about ${sol(lamports, lamports < 10_000_000n ? 4 : 2)} SOL`
                : null
              : price
                ? null
                : "Dollar entry opens once the live SOL price loads."}
          </p>
          <div role="group" aria-label="Enter the amount in" className="flex shrink-0 rounded-full bg-paper p-[3px]">
            {(["sol", "usd"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => switchUnit(option)}
                aria-pressed={unit === option}
                disabled={option === "usd" && !price}
                aria-describedby={option === "usd" && !price ? "latch-amount-note" : undefined}
                className="h-7 rounded-full px-2.5 text-[12px] font-medium text-muted transition-colors hover:text-ink aria-pressed:bg-ink aria-pressed:text-paper disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:text-muted"
              >
                {option === "sol" ? "SOL" : "USD"}
              </button>
            ))}
          </div>
        </div>
        {usable !== null && usable >= SHARE_MIN_LAMPORTS && (
          <div className="mt-3 flex gap-1.5">
            {SHARES.map((share) => (
              <button
                key={share.toString()}
                type="button"
                onClick={() => fillShare((usable * share) / 100n)}
                className="h-[34px] flex-1 rounded-[10px] bg-paper text-[13px] font-medium text-muted hover:text-ink"
              >
                {share === 100n ? "Max" : `${share}%`}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3.5 rounded-[18px] bg-forest px-[18px] pt-[18px] pb-4 text-paper" aria-live="polite">
        <div className="text-[13px] text-forest-soft">You lock at least</div>
        <div className={`tabular font-display text-[42px] font-medium sm:text-[50px] tracking-[-0.04em] transition-opacity ${loading ? "opacity-50" : ""}`}>
          {quote ? usd(quote.lockedValueMicroUsd) : "$ ‒"}
        </div>
        <div className="tabular text-[13px] text-forest-soft">
          {quote ? `at ${usd(quote.worstPriceMicroUsd)} per SOL, worst case within ${slippage}` : error ?? "Enter an amount to see your lock"}
        </div>
      </div>

      <dl className="tabular mt-4 text-sm">
        <div className="flex justify-between py-[11px] text-muted">
          <dt>{preview && BigInt(preview.fundingPerDayMicroUsd) < 0n ? "Costing now" : "Earning now"}</dt>
          <dd className="font-medium text-ink">{preview ? `about ${usd(abs(preview.fundingPerDayMicroUsd))} a day` : "‒"}</dd>
        </div>
        <div className="flex justify-between border-t border-line py-[11px] text-muted">
          <dt>Fee</dt>
          <dd className="font-medium text-ink">{quote ? usd(quote.feeMicroUsd) : "‒"}</dd>
        </div>
        <div className="flex justify-between border-t border-line py-[11px] text-muted">
          <dt>Safety</dt>
          <dd className="font-medium text-ink">
            {preview
              ? hasPrice(preview.liquidationPriceMicroUsd)
                ? `${SAFETY_TEXT[preview.safety]} until SOL passes ${usd(preview.liquidationPriceMicroUsd, { cents: false })}`
                : SAFETY_TEXT[preview.safety]
              : "‒"}
          </dd>
        </div>
        {preview?.needsOnboarding && wallet.address && (
          <div className="flex justify-between border-t border-line py-[11px] text-muted">
            <dt>First time</dt>
            <dd className="font-medium text-ink">One-time Phoenix account setup</dd>
          </div>
        )}
      </dl>

      <button
        type="button"
        onClick={onAction}
        disabled={!actionEnabled}
        aria-busy={send.busy || setup.busy}
        className="mt-4 flex h-[58px] w-full items-center justify-center gap-2.5 rounded-full bg-ink text-[17px] font-medium text-paper transition-[transform,background] duration-300 ease-out-expo hover:bg-[#26251f] active:scale-[.98] disabled:cursor-not-allowed disabled:bg-[#d5d4cc] disabled:text-muted"
      >
        {send.state.status === "working"
          ? send.state.label
          : setup.state.status === "working"
            ? setup.state.label
            : canLatch && quote
              ? `Latch ${sol(quote.depositLamports)} SOL`
              : action}
        {canLatch && <ArrowIcon />}
      </button>
      {send.state.status === "idle" && (
        <SendNote state={setup.state} done="Your Phoenix account is ready. Now press Latch." />
      )}
      <SendNote state={send.state} done="Latched." />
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
