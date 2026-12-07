"use client";

import { useState } from "react";
import { TokenLogo, type LogoName } from "./kit";
import { FlowStatus, primaryButton } from "./flow-steps";
import { SendNote, useSend } from "./use-send";
import { useWallet } from "./wallet";
import { api, type StakeDirection, type StakingSummary } from "@/lib/client/api";
import { hasPrice, lamportsToSolInput, lamportsToUsd, sol, solToLamports, usd } from "@/lib/client/format";
import { jitoToLamports, lamportsToJito, yearlyRateText, type PoolRate } from "@/lib/client/staking";

// "Your SOL always earns": SOL the user is not latching can sit staked as JitoSOL, and comes back as SOL
// whenever they ask (or when they latch). Each move is one swap the user approves in their wallet.

const DONE_TEXT: Record<StakeDirection, string> = {
  stake: "Staked. Your SOL is earning.",
  unstake: "Unstaked. Your SOL is back in your wallet.",
};

const SOON: { logo: LogoName; name: string; note: string }[] = [
  { logo: "hsol", name: "hSOL", note: "Helius validators" },
  { logo: "msol", name: "mSOL", note: "Marinade, spread wide" },
  { logo: "jupsol", name: "JupSOL", note: "Jupiter validator" },
  { logo: "inf", name: "INF", note: "Sanctum, a basket" },
  { logo: "bsol", name: "bSOL", note: "BlazeStake, smaller validators" },
];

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
  const rate = yearlyRateText(summary?.yearlyRate ?? null);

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
    <section aria-labelledby="stake-heading" className="lift rounded-[20px] bg-paper p-[18px] shadow-panel md:p-[22px]">
      <div className="flex items-center justify-between gap-3">
        <h2 id="stake-heading" className="font-display text-[19px] leading-tight font-medium tracking-[-0.015em]">
          While your SOL is free
        </h2>
      </div>
      <p className="mt-1 text-sm leading-relaxed text-muted">Stake it so it still earns. Latch swaps it back to SOL when you latch or ask.</p>

      <ul
        aria-label="Ways to stake"
        className="-mx-[18px] mt-3 flex snap-x snap-mandatory scroll-px-[18px] gap-2 overflow-x-auto px-[18px] pt-[3px] pb-1.5 [scrollbar-width:none] md:-mx-[22px] md:px-[22px] lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0"
      >
        <li className="grid flex-[0_0_128px] snap-start gap-1.5 rounded-2xl bg-paper p-3 shadow-[0_0_0_2px_var(--color-ink)]">
          <span className="flex items-center gap-[7px] text-[13.5px] font-semibold">
            <TokenLogo name="jitosol" size={20} />
            JitoSOL
          </span>
          <span className="tabular font-display text-xl leading-none font-medium">{summary?.yearlyRate == null ? "‒" : `${(summary.yearlyRate * 100).toFixed(1)}%`}</span>
          <small className="text-[11.5px] leading-snug text-muted">Jito, adds block tips. In use.</small>
        </li>
        {SOON.map((token) => (
          <li key={token.name} className="grid flex-[0_0_128px] snap-start gap-1.5 rounded-2xl bg-paper p-3 shadow-[0_0_0_1px_var(--color-line)]">
            <span className="flex items-center gap-[7px] text-[13.5px] font-semibold text-muted">
              <span className="opacity-60">
                <TokenLogo name={token.logo} size={20} />
              </span>
              {token.name}
            </span>
            <span className="text-[13px] leading-5 font-semibold text-muted">Not yet available</span>
            <small className="text-[11.5px] leading-snug text-muted">{token.note}</small>
          </li>
        ))}
      </ul>

      <div className="forest-card mt-3.5 rounded-[18px] px-[18px] pt-[18px] pb-4 text-paper">
        <div className="text-[13px] text-forest-soft">Staked</div>
        <div className="tabular font-display text-[34px] font-medium tracking-[-0.04em] sm:text-[40px]">
          {summary ? `${sol(staked, staked > 0n && staked < 10_000_000n ? 4 : 2)} SOL` : "‒"}
        </div>
        <div className="tabular text-[13px] text-forest-soft">
          {summary && price && staked > 0n ? `${usd(lamportsToUsd(staked, price))}, ` : ""}
          {staked > 0n ? `earning ${rate} while staked` : `Stake to start earning ${rate}`}
        </div>
      </div>

      <div role="group" aria-label="Stake or unstake" className="mt-4 flex rounded-full bg-card p-[3px]">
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

      <div className="mt-3 rounded-[18px] bg-card px-[18px] py-3.5 transition-shadow duration-200 has-[input:focus]:bg-paper has-[input:focus]:shadow-[0_0_0_1px_var(--color-forest),0_0_0_4px_rgba(15,61,48,.08)] has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-forest">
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
        className={`${primaryButton} mt-3.5 h-[52px] text-[16px]`}
      >
        {send.state.status === "working" ? send.state.label : action}
      </button>
      <SendNote state={send.state} done={DONE_TEXT[direction]} />
      {unavailable && summary && (
        <p className="mt-2 text-center text-[13px] text-amber-ink">These figures may be out of date.</p>
      )}
    </section>
  );
}
