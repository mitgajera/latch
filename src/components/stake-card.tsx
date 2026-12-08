"use client";

import { useEffect, useState } from "react";
import { SlidingPill, TokenLogo, useSlidingPill } from "./kit";
import { DoneMark, FlowStatus, FlowStep, primaryButton, ReviewList, ReviewRow, secondaryButton, SolscanLink, StepHeading } from "./flow-steps";
import { Sheet } from "./sheet";
import { SendNote, useSend } from "./use-send";
import { useWallet } from "./wallet";
import { api, type StakeDirection, type StakedToken, type StakingSummary } from "@/lib/client/api";
import { hasPrice, lamportsToSolInput, lamportsToUsd, sol, solToLamports, usd } from "@/lib/client/format";
import { lamportsToTokens, poolRateOf, tokensToLamports } from "@/lib/client/staking";
import { STAKE_TOKENS, stakeToken, type StakeTokenId } from "@/lib/staking/tokens";

// "Your SOL always earns": SOL the user is not latching can sit staked as one of the tokens in tokens.ts,
// and comes back as SOL whenever they ask (or when they latch). Each move is one swap the user reviews
// here and approves in their wallet.

// The most a stake or unstake costs in network fees: the signature plus the capped priority fee.
const MAX_FEE_LAMPORTS = 105_000n;

const percent = (rate: number | null | undefined) => (rate == null ? null : `${(rate * 100).toFixed(1)}%`);
const amountText = (atoms: bigint) => sol(atoms, atoms > 0n && atoms < 10_000_000n ? 4 : 2);

export function StakeCard({
  summary,
  unavailable,
  priceMicroUsd,
  onChanged,
}: {
  summary: StakingSummary | null;
  unavailable: boolean;
  priceMicroUsd: string | null;
  onChanged: () => void;
}) {
  const wallet = useWallet();
  const send = useSend(onChanged);
  const [tokenId, setTokenId] = useState<StakeTokenId>("jitosol");
  const [direction, setDirection] = useState<StakeDirection>("stake");
  const [amount, setAmount] = useState("");
  // Max on unstake sends every atom held, which a SOL amount typed back could miss by rounding.
  const [allHeld, setAllHeld] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  // The atoms an unstake sends, fixed when the review opens so a refresh cannot change them under it.
  const [reviewAtoms, setReviewAtoms] = useState<bigint | null>(null);
  const directionGroup = useSlidingPill<HTMLDivElement>(direction);
  const tokenGroup = useSlidingPill<HTMLDivElement>(tokenId);
  // Yearly rates without a wallet, so the picker shows them before sign-in too.
  const [yields, setYields] = useState<Partial<Record<StakeTokenId, number | null>>>({});
  useEffect(() => {
    let alive = true;
    api
      .stakeYields()
      .then(({ tokens }) => alive && setYields(Object.fromEntries(tokens.map((entry) => [entry.id, entry.yearlyRate]))))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const yearlyOf = (id: StakeTokenId) => summary?.tokens.find((entry) => entry.id === id)?.yearlyRate ?? yields[id] ?? null;

  const token = stakeToken(tokenId);
  const held: StakedToken | null = summary?.tokens.find((entry) => entry.id === tokenId) ?? null;
  const rate = held?.pool ? poolRateOf(held.pool) : null;
  const atomsHeld = held ? BigInt(held.atoms) : 0n;
  const heldValue = held?.valueLamports != null ? BigInt(held.valueLamports) : 0n;
  const totalStaked = summary ? BigInt(summary.stakedLamports) : 0n;
  // Every token the wallet holds, for the list under the form; tapping one opens its unstake.
  const heldTokens = (summary?.tokens ?? []).filter((entry) => BigInt(entry.atoms) > 0n);
  const price = hasPrice(priceMicroUsd) ? BigInt(priceMicroUsd) : null;
  const stakeable = summary ? BigInt(summary.stakeableLamports) : 0n;
  const available = direction === "stake" ? stakeable : heldValue;
  const lamports = solToLamports(amount);
  const yearly = percent(yearlyOf(tokenId));

  const clearAmount = () => {
    setAmount("");
    setAllHeld(false);
    send.reset();
  };
  const pick = (next: StakeTokenId) => {
    if (next === tokenId || send.busy) return;
    setTokenId(next);
    clearAmount();
  };
  const choose = (next: StakeDirection) => {
    if (next === direction) return;
    setDirection(next);
    clearAmount();
  };
  const type = (text: string) => {
    setAmount(text.replace(",", "."));
    setAllHeld(false);
    if (send.state.status !== "working") send.reset();
  };
  const fillMax = () => {
    setAmount(lamportsToSolInput(available));
    setAllHeld(direction === "unstake");
    send.reset();
  };

  const minimum = direction === "stake" && summary ? BigInt(summary.minStakeLamports) : 1_000_000n;
  const tooMuch = lamports !== null && lamports > available;
  // The atoms an unstake sends, and the SOL the server counts them as (rounded down), so checks match.
  const unstakeAtoms = direction === "unstake" && rate && lamports !== null ? (allHeld ? atomsHeld : lamportsToTokens(lamports, rate)) : null;
  const counted = unstakeAtoms !== null && rate ? tokensToLamports(unstakeAtoms, rate) : lamports;
  const tooLittle = counted !== null && lamports !== null && lamports > 0n && counted < minimum;
  const priced = rate !== null;
  const canSend = Boolean(summary && priced && wallet.canSign && lamports && !tooMuch && !tooLittle && !send.locked);

  // What comes back, at the token's own rate. The swap guarantees at least this less 1.5%.
  const expected =
    lamports === null || !rate ? null : direction === "stake" ? `${amountText(lamportsToTokens(lamports, rate))} ${token.symbol}` : `${amountText(counted ?? 0n)} SOL`;
  const amountLabel = lamports ? `${amountText(lamports)} SOL` : "";

  const run = () => {
    const authority = wallet.address;
    if (!authority || !summary || !lamports) return;
    const atoms = direction === "stake" ? lamports : reviewAtoms;
    if (!atoms) return;
    void send.run(async () => {
      const built = await api.stakeTransaction(authority, direction, tokenId, atoms);
      // A consistency check of the figures the server reports beside the transaction, not a decode of it.
      if (built.token !== tokenId || built.direction !== direction || built.amountIn !== atoms.toString()) {
        return { reason: "That swap did not match what you reviewed, so nothing was sent. Please try again." };
      }
      return { transaction: built.transaction };
    });
  };
  const closeReview = () => {
    if (send.busy) return;
    setReviewing(false);
    if (send.state.status === "done") clearAmount();
    else send.reset();
  };

  let action = direction === "stake" ? `Stake as ${token.symbol}` : `Unstake ${token.symbol}`;
  if (!wallet.configured) action = "Wallet sign-in is not configured";
  else if (!wallet.ready) action = "Loading your wallet";
  else if (!wallet.address) action = "Sign in to stake";
  else if (!wallet.canSign) action = "Reconnect your wallet";
  else if (!summary) action = unavailable ? "Staking is not available right now" : "Loading";
  else if (!priced) action = `${token.symbol} cannot be priced right now`;
  else if (available === 0n) action = direction === "stake" ? "No SOL free to stake" : `No ${token.symbol} held`;
  else if (tooMuch) action = direction === "stake" ? "More than you can stake" : `More than your ${token.symbol}`;
  else if (tooLittle) action = `At least ${sol(minimum, 3)} SOL`;
  else if (lamports) action = direction === "stake" ? `Stake ${amountLabel} as ${token.symbol}` : `Unstake ${amountLabel} of ${token.symbol}`;
  const openReview = () => {
    setReviewAtoms(unstakeAtoms);
    setReviewing(true);
  };
  const onAction = !wallet.address ? wallet.login : !wallet.canSign ? wallet.reconnect : openReview;
  const enabled = wallet.configured && wallet.ready && (!wallet.address || !wallet.canSign || canSend);
  const done = send.state.status === "done";

  return (
    <section aria-labelledby="stake-heading" className="min-w-0 rounded-[20px] bg-card p-[18px] shadow-[0_0_0_1px_var(--color-line)]">
      <div className="mb-3 flex items-center justify-between gap-2.5">
        <h2 id="stake-heading" className="font-display text-[15px] leading-[1.2] font-medium tracking-[-0.015em]">
          While your SOL is free
        </h2>
        <span className="inline-flex h-6 items-center rounded-full bg-paper px-[9px] text-xs font-semibold whitespace-nowrap text-muted shadow-[0_0_0_1px_var(--color-line)]">
          {STAKE_TOKENS.some((option) => yearlyOf(option.id) !== null) ? "live rates" : "rates loading"}
        </span>
      </div>
      <p className="text-[13px] text-muted">Stake it so it still earns. Latch swaps it back to SOL when you latch or ask.</p>

      <div
        ref={tokenGroup}
        role="radiogroup"
        aria-label="Choose how to stake"
        className="relative isolate -mx-[18px] mt-3 flex snap-x snap-mandatory scroll-px-[18px] gap-2 overflow-x-auto px-[18px] pt-[3px] pb-1.5 [scrollbar-width:none] lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden"
      >
        <SlidingPill className="rounded-2xl shadow-[0_0_0_2px_var(--color-ink)]" />
        {STAKE_TOKENS.map((option) => {
          const entry = summary?.tokens.find((candidate) => candidate.id === option.id);
          const optionRate = percent(yearlyOf(option.id));
          const optionHeld = entry?.valueLamports != null ? BigInt(entry.valueLamports) : 0n;
          const checked = option.id === tokenId;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => pick(option.id)}
              disabled={send.busy}
              className="grid flex-[0_0_128px] snap-start content-start gap-1.5 rounded-2xl bg-paper p-3 text-left shadow-[0_0_0_1px_var(--color-line)] transition-transform duration-[260ms] ease-spring active:scale-[.97] disabled:cursor-not-allowed"
            >
              <span className="flex items-center gap-[7px] text-[13.5px] font-semibold">
                <TokenLogo name={option.id} size={24} />
                {option.symbol}
              </span>
              <span className="tabular font-display text-xl leading-none font-medium">{optionRate ?? "‒"}</span>
              <small className="tabular text-[11.5px] leading-[1.3] text-muted">
                {optionHeld > 0n ? `${amountText(optionHeld)} SOL staked` : option.detail}
              </small>
            </button>
          );
        })}
      </div>

      <div ref={directionGroup} role="group" aria-label="Stake or unstake" className="relative isolate mt-3 flex rounded-full bg-canvas p-[3px]">
        <SlidingPill />
        {(["stake", "unstake"] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => choose(option)}
            aria-pressed={direction === option}
            disabled={send.busy}
            className="h-9 flex-1 rounded-full text-[14px] font-semibold text-muted transition-colors duration-250 hover:text-ink aria-pressed:text-ink disabled:cursor-not-allowed"
          >
            {option === "stake" ? "Stake" : "Unstake"}
          </button>
        ))}
      </div>

      <div className="mt-3 rounded-[18px] bg-paper px-[18px] py-3.5 transition-shadow duration-200 has-[input:focus]:shadow-[0_0_0_1px_var(--color-forest),0_0_0_4px_rgba(15,61,48,.08)] has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-forest">
        <label htmlFor="stake-amount" className="text-[13px] text-muted">
          {direction === "stake" ? `SOL to stake as ${token.symbol}` : `SOL to unstake from ${token.symbol}`}
        </label>
        <div className="flex items-baseline gap-1.5">
          <input
            id="stake-amount"
            inputMode="decimal"
            placeholder="0"
            value={amount}
            onChange={(event) => type(event.target.value)}
            className="tabular min-w-0 flex-1 bg-transparent font-display text-[30px] font-medium tracking-[-0.04em] outline-none placeholder:text-muted/50"
            aria-invalid={tooMuch || tooLittle || (amount.trim() !== "" && lamports === null)}
            aria-describedby="stake-amount-note"
          />
          <span className="text-base text-muted">SOL</span>
          <button
            type="button"
            onClick={fillMax}
            disabled={!summary || available === 0n || send.busy}
            className="press h-8 shrink-0 rounded-full bg-paper px-3 text-[13px] font-semibold text-muted shadow-hairline hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            Max
          </button>
        </div>
        <p id="stake-amount-note" className="tabular mt-0.5 text-[13px] text-muted">
          {!summary
            ? null
            : direction === "stake"
              ? `${sol(stakeable, 3)} SOL free. Latch keeps ${sol(BigInt(summary.reserveLamports), 2)} SOL in your wallet for fees.`
              : `${sol(heldValue, 3)} SOL staked as ${token.symbol}${totalStaked > heldValue ? `, ${sol(totalStaked, 3)} SOL across all` : ""}.`}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onAction}
          disabled={!enabled}
          className="press inline-flex h-10 max-w-full items-center justify-center rounded-full bg-paper px-4 text-sm font-semibold whitespace-nowrap shadow-[0_0_0_1px_var(--color-decor)] hover:shadow-[0_0_0_1px_var(--color-ink)] disabled:cursor-not-allowed disabled:text-muted disabled:hover:shadow-[0_0_0_1px_var(--color-decor)]"
        >
          {action}
        </button>
        <span className="text-[12.5px] text-muted">Unstake any time</span>
      </div>
      {heldTokens.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-[13px] font-semibold text-ink-2">Your staked SOL</h3>
            <span className="tabular text-[13px] text-muted">{sol(totalStaked, 3)} SOL in all</span>
          </div>
          <ul className="mt-1">
            {heldTokens.map((entry) => (
              <li key={entry.id} className="border-t border-line first:border-t-0">
                <button
                  type="button"
                  onClick={() => {
                    pick(entry.id);
                    choose("unstake");
                  }}
                  disabled={send.busy}
                  aria-label={`Unstake from ${entry.symbol}`}
                  className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2.5 text-left disabled:cursor-not-allowed"
                >
                  <TokenLogo name={entry.id} size={28} />
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold">{entry.symbol}</span>
                    <span className="tabular block text-[12.5px] text-muted">
                      {amountText(BigInt(entry.atoms))} {entry.symbol}
                      {percent(yearlyOf(entry.id)) ? ` · earning ${percent(yearlyOf(entry.id))} a year` : ""}
                    </span>
                  </span>
                  <span className="tabular text-right text-[14px] font-semibold whitespace-nowrap">
                    {entry.valueLamports != null ? `${amountText(BigInt(entry.valueLamports))} SOL` : "‒"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {unavailable && summary && <p className="mt-2 text-center text-[13px] text-amber-ink">These figures may be out of date.</p>}

      <Sheet open={reviewing} onClose={send.busy ? undefined : closeReview} label={done ? (direction === "stake" ? "Staked" : "Unstaked") : "Review your stake"}>
        {done && send.state.status === "done" ? (
          <FlowStep key="done" label={direction === "stake" ? "Staked" : "Unstaked"} className="grid justify-items-center pt-2 text-center">
            <DoneMark />
            <StepHeading className="mt-4 text-[26px]!">{direction === "stake" ? "Staked" : "Unstaked"}</StepHeading>
            <p className="mt-1.5 text-sm text-muted">
              {direction === "stake" ? `Your SOL is earning as ${token.symbol}.` : "Your SOL is back in your wallet."} Confirmed on Solana.
            </p>
            <p className="mt-3 text-sm text-forest">
              <SolscanLink signature={send.state.signature} />
            </p>
            <button type="button" onClick={closeReview} className={`${primaryButton} mt-5 h-[50px] text-[15.5px]`}>
              Done
            </button>
          </FlowStep>
        ) : (
          <FlowStep key="review" label="Review your stake" onEscape={closeReview}>
            <StepHeading focusKey={send.busy ? "signing" : "review"} className="text-[24px]!">
              {direction === "stake" ? `Stake ${amountLabel}` : `Unstake ${amountLabel}`}
            </StepHeading>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              {direction === "stake"
                ? `As ${token.symbol}${yearly ? `, about ${yearly} a year` : ""}. Unstake any time.`
                : `From ${token.symbol} back to SOL in your wallet.`}
            </p>
            <ReviewList className="mt-3.5">
              {expected && <ReviewRow label="You get about" value={expected} />}
              {price && lamports && <ReviewRow label="Worth now" value={usd(lamportsToUsd(lamports, price))} />}
              <ReviewRow label="Network fee" value={`at most ${sol(MAX_FEE_LAMPORTS, 6)} SOL`} />
            </ReviewList>
            <p className="mt-2 text-xs leading-relaxed text-muted">Swapped through Jupiter. Latch refuses any swap more than 1.5% below {token.symbol}&apos;s own on-chain rate.</p>
            <FlowStatus text={send.state.status === "working" ? send.state.label : null} />
            <SendNote state={send.state} done={direction === "stake" ? "Staked." : "Unstaked."} />
            <div className="mt-4 grid gap-2">
              <button type="button" onClick={run} disabled={!canSend} aria-busy={send.busy} className={`${primaryButton} h-[50px] text-[15.5px]`}>
                {send.state.status === "working" ? (
                  <>
                    <span aria-hidden="true" className="size-5 animate-spin rounded-full border-[2.5px] border-mint/30 border-t-mint motion-reduce:animate-none" />
                    {send.state.label}
                  </>
                ) : (
                  action
                )}
              </button>
              <button type="button" onClick={closeReview} disabled={send.busy} className={`${secondaryButton} h-11 bg-transparent text-[15px] font-semibold text-muted`}>
                Not now
              </button>
            </div>
          </FlowStep>
        )}
      </Sheet>
    </section>
  );
}
