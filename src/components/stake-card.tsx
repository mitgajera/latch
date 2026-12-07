"use client";

import { useState } from "react";
import { TokenLogo } from "./kit";
import { FlowStatus } from "./flow-steps";
import { SendNote, useSend } from "./use-send";
import { useWallet } from "./wallet";
import { api, type StakeDirection, type StakingSummary } from "@/lib/client/api";
import { hasPrice, lamportsToSolInput, lamportsToUsd, sol, solToLamports, usd } from "@/lib/client/format";
import { jitoToLamports, lamportsToJito, type PoolRate } from "@/lib/client/staking";

// "Your SOL always earns": SOL the user is not latching can sit staked as JitoSOL, and comes back as SOL
// whenever they ask (or when they latch). Each move is one swap the user approves in their wallet.

const DONE_TEXT: Record<StakeDirection, string> = {
  stake: "Staked. Your SOL is earning.",
  unstake: "Unstaked. Your SOL is back in your wallet.",
};

function poolOf(summary: StakingSummary): PoolRate {
  return { totalLamports: BigInt(summary.pool.totalLamports), poolTokenSupply: BigInt(summary.pool.poolTokenSupply) };
}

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
  const [direction, setDirection] = useState<StakeDirection>("stake");
  const [amount, setAmount] = useState("");
  // Max on unstake sends every JitoSOL atom, which a SOL amount typed back could miss by rounding.
  const [allStaked, setAllStaked] = useState(false);

  const price = hasPrice(priceMicroUsd) ? BigInt(priceMicroUsd) : null;
  const staked = summary ? BigInt(summary.jitoValueLamports) : 0n;
  const stakeable = summary ? BigInt(summary.stakeableLamports) : 0n;
  const available = direction === "stake" ? stakeable : staked;
  const lamports = solToLamports(amount);
  // Jito's own current yearly rate; nothing is shown in its place until it is known.
  const rate = summary?.yearlyRate == null ? null : `${(summary.yearlyRate * 100).toFixed(1)}% a year`;

  const choose = (next: StakeDirection) => {
    if (next === direction) return;
    setDirection(next);
    setAmount("");
    setAllStaked(false);
    send.reset();
  };
  const type = (text: string) => {
    setAmount(text.replace(",", "."));
    setAllStaked(false);
    if (send.state.status !== "working") send.reset();
  };
  const fillMax = () => {
    setAmount(lamportsToSolInput(available));
    setAllStaked(direction === "unstake");
    send.reset();
  };

  const minimum = direction === "stake" && summary ? BigInt(summary.minStakeLamports) : 1_000_000n;
  const tooMuch = lamports !== null && lamports > available;
  // An unstake is checked by the server on the JitoSOL it converts to, rounded down, so the same here.
  const counted =
    lamports !== null && direction === "unstake" && summary && !allStaked
      ? jitoToLamports(lamportsToJito(lamports, poolOf(summary)), poolOf(summary))
      : lamports;
  const tooLittle = counted !== null && lamports !== null && lamports > 0n && counted < minimum;
  const canSend = Boolean(summary && wallet.canSign && lamports && !tooMuch && !tooLittle && !send.locked);

  const run = () => {
    const authority = wallet.address;
    if (!authority || !summary || !lamports) return;
    const atoms = direction === "stake" ? lamports : allStaked ? BigInt(summary.jitoAtoms) : lamportsToJito(lamports, poolOf(summary));
    void send.run(async () => {
      const built = await api.stakeTransaction(authority, direction, atoms);
      return { transaction: built.transaction };
    });
  };

  let action = direction === "stake" ? "Stake" : "Unstake";
  if (!wallet.configured) action = "Wallet sign-in is not configured";
  else if (!wallet.ready) action = "Loading your wallet";
  else if (!wallet.address) action = "Sign in to stake";
  else if (!wallet.canSign) action = "Reconnect your wallet";
  else if (!summary) action = unavailable ? "Staking is not available right now" : "Loading";
  else if (available === 0n) action = direction === "stake" ? "No SOL free to stake" : "Nothing staked yet";
  else if (tooMuch) action = direction === "stake" ? "More than you can stake" : "More than you have staked";
  else if (tooLittle) action = `At least ${sol(minimum, 3)} SOL`;
  else if (lamports) action = `${direction === "stake" ? "Stake" : "Unstake"} ${sol(lamports, lamports < 10_000_000n ? 4 : 2)} SOL`;
  const onAction = !wallet.address ? wallet.login : !wallet.canSign ? wallet.reconnect : run;
  const enabled = wallet.configured && wallet.ready && (!wallet.address || !wallet.canSign || canSend);

  return (
    <section
      aria-labelledby="stake-heading"
      className="min-w-0 rounded-[20px] bg-card p-[18px] shadow-[0_0_0_1px_var(--color-line)]"
    >
      <div className="mb-3 flex items-center justify-between gap-2.5">
        <h2 id="stake-heading" className="font-display text-[15px] leading-[1.2] font-medium tracking-[-0.015em]">
          While your SOL is free
        </h2>
        <span className="inline-flex h-6 items-center rounded-full bg-paper px-[9px] text-xs font-semibold whitespace-nowrap text-muted shadow-[0_0_0_1px_var(--color-line)]">
          {rate ? "live rate" : "rate loading"}
        </span>
      </div>
      <p className="text-[13px] text-muted">Stake it so it still earns. Latch swaps it back to SOL when you latch or ask.</p>

      <div className="mt-3 grid grid-cols-2 gap-2 pt-[3px] pb-1.5 lg:grid-cols-3">
        <div aria-label="Staking with JitoSOL" className="grid content-start gap-1.5 rounded-2xl bg-paper p-3 text-left shadow-[0_0_0_2px_var(--color-ink)]">
          <span className="flex items-center gap-[7px] text-[13.5px] font-semibold">
            <TokenLogo name="jitosol" size={20} />
            JitoSOL
          </span>
          <span className="tabular font-display text-xl leading-none font-medium">{rate ? rate.replace(" a year", "") : "‒"}</span>
          <small className="text-[11.5px] leading-snug text-muted">
            {rate ? "Jito, adds block tips" : !wallet.address ? "Rate after sign-in" : unavailable ? "Rate not available" : "Loading"}
          </small>
        </div>
        <div className="grid content-start gap-1.5 rounded-2xl bg-paper p-3 shadow-[0_0_0_1px_var(--color-line)]">
          <span className="text-[13.5px] font-semibold">Staked</span>
          <span className="tabular font-display text-xl leading-none font-medium">
            {summary ? `${sol(staked, staked > 0n && staked < 10_000_000n ? 4 : 2)} SOL` : "‒"}
          </span>
          <small className="tabular text-[11.5px] leading-snug text-muted">
            {summary && price && staked > 0n ? `${usd(lamportsToUsd(staked, price))}, earning` : "Stake to start earning"}
          </small>
        </div>
      </div>

      <div role="group" aria-label="Stake or unstake" className="mt-2 flex rounded-full bg-canvas p-[3px]">
        {(["stake", "unstake"] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => choose(option)}
            aria-pressed={direction === option}
            disabled={send.busy}
            className="h-9 flex-1 rounded-full text-[14px] font-semibold text-muted transition-[background-color,color,box-shadow] duration-300 ease-out-expo hover:text-ink aria-pressed:bg-paper aria-pressed:text-ink aria-pressed:shadow-segment disabled:cursor-not-allowed"
          >
            {option === "stake" ? "Stake" : "Unstake"}
          </button>
        ))}
      </div>

      <div className="mt-3 rounded-[18px] bg-paper px-[18px] py-3.5 transition-shadow duration-200 has-[input:focus]:bg-paper has-[input:focus]:shadow-[0_0_0_1px_var(--color-forest),0_0_0_4px_rgba(15,61,48,.08)] has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-forest">
        <label htmlFor="stake-amount" className="text-[13px] text-muted">
          {direction === "stake" ? "SOL to stake" : "SOL to unstake"}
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
              : `${sol(staked, 3)} SOL staked, back in your wallet in one approval.`}
        </p>
      </div>

      <FlowStatus text={send.state.status === "working" ? send.state.label : null} />
      <button
        type="button"
        onClick={onAction}
        disabled={!enabled}
        aria-busy={send.busy}
        className="press mt-3 inline-flex h-10 max-w-full items-center justify-center rounded-full bg-paper px-4 text-sm font-semibold whitespace-nowrap shadow-[0_0_0_1px_var(--color-decor)] hover:shadow-[0_0_0_1px_var(--color-ink)] disabled:cursor-not-allowed disabled:text-muted disabled:hover:shadow-[0_0_0_1px_var(--color-decor)]"
      >
        {send.state.status === "working" ? send.state.label : action}
      </button>
      <span className="mt-3 ml-3 inline-block text-[12.5px] text-muted">Unstake any time</span>
      <SendNote state={send.state} done={DONE_TEXT[direction]} />
      {unavailable && summary && (
        <p className="mt-2 text-center text-[13px] text-amber-ink">These figures may be out of date.</p>
      )}
    </section>
  );
}
