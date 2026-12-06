"use client";

import { useCallback, useEffect, useState } from "react";
import { Figure, usdFormat } from "./figure";
import { ChartState } from "./state-panel";
import { fetchBacktest, feePercent, momentsPhrase, type BacktestJson, type BacktestRowJson } from "@/lib/client/backtest";
import { changeDirection, formatChange } from "@/lib/client/change";
import { usd } from "@/lib/client/format";

const SOL = 1_000_000_000n;
const AMOUNTS = [1n, 10n, 100n] as const;
const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const money = usdFormat();

function useBacktest(sol: bigint) {
  const [data, setData] = useState<BacktestJson | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetchBacktest(sol * SOL, controller.signal)
      .then((result) => {
        setData(result);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [sol, attempt]);
  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);
  // The last answer stays on screen while another amount loads, so the card does not jump.
  return { data, failed, retry };
}

function Row({ row }: { row: BacktestRowJson }) {
  const bps = Number(row.changeBps);
  const direction = changeDirection(bps);
  const tone = direction === "up" ? "bg-mint text-mint-ink" : direction === "down" ? "bg-amber text-amber-ink" : "bg-card text-ink";
  const spoken = direction === "flat" ? "barely moved" : `went ${direction} ${formatChange(bps).slice(1)}`;
  return (
    <li className="grid grid-cols-[1fr_auto_auto] items-center gap-x-2.5 border-t sm:gap-x-3 border-line py-3 first:border-t-0">
      <div className="min-w-0">
        <div className="tabular text-[13px] text-muted">{dateFormat.format(row.at)}</div>
        <div className="text-[15px] leading-snug font-medium">{row.kind === "rates" ? "Rate decision" : "Inflation report"}</div>
      </div>
      <span className={`tabular w-[60px] rounded-full py-1 sm:w-[68px] text-center text-[13px] font-medium ${tone}`}>
        <span aria-hidden="true">{formatChange(bps)}</span>
        <span className="sr-only">While shielded, SOL {spoken}.</span>
      </span>
      <div className="min-w-[88px] text-right sm:min-w-[104px]">
        <div className="tabular text-[15px] font-medium">
          <span className="sr-only">Kept </span>
          {usd(row.keptMicroUsd)}
        </div>
        <div className="tabular text-[12px] text-muted">SOL alone {usd(row.plainMicroUsd)}</div>
      </div>
    </li>
  );
}

function NetLine({ data }: { data: BacktestJson }) {
  const net = BigInt(data.totals.netMicroUsd);
  const earnings = BigInt(data.totals.earningsMicroUsd);
  const covered = data.totals.events - data.totals.earningsMissing;
  const cents = net < 0n ? -net : net;
  return (
    <p className="mt-3 text-sm leading-relaxed text-muted">
      {cents < 10_000n ? (
        <>Up and down moves cancelled out: the shield ended level with SOL alone.</>
      ) : net > 0n ? (
        <>
          Taken together the moves went down, so the shield kept{" "}
          <span className="tabular font-medium text-ink">{usd(net)}</span> more than SOL alone.
        </>
      ) : (
        <>
          Taken together the moves went up, so SOL alone ended{" "}
          <span className="tabular font-medium text-ink">{usd(-net)}</span> ahead. A shield holds still both ways.
        </>
      )}{" "}
      {covered > 0 && (
        <>
          Hourly earnings while shielded: <span className="tabular font-medium text-ink">{usd(earnings, { sign: true })}</span>
          {data.totals.earningsMissing > 0 && ` (${covered} of ${data.totals.events} moments)`}.
        </>
      )}
    </p>
  );
}

// "If you had shielded every rate decision and inflation report in the last 90 days", from real
// Phoenix hourly prices and the same window Event Shield uses.
export function ShieldBacktest() {
  const [amount, setAmount] = useState<bigint>(AMOUNTS[0]);
  const { data, failed, retry } = useBacktest(amount);
  const shown = data;
  const loadingAmount = data !== null && BigInt(data.lamports) !== amount * SOL;

  return (
    <div className="rounded-[24px] bg-paper p-5 shadow-card sm:rounded-[28px] sm:p-[26px]">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h3 className="font-display text-[22px] leading-tight font-medium tracking-[-0.02em]">If you had shielded them</h3>
        <div role="group" aria-label="Amount of SOL" className="flex gap-1 rounded-full bg-card p-1">
          {AMOUNTS.map((option) => (
            <button
              key={option.toString()}
              type="button"
              aria-pressed={amount === option}
              onClick={() => setAmount(option)}
              className={`h-7 rounded-full px-3 text-[12px] font-medium whitespace-nowrap transition-[color,background-color,box-shadow] duration-200 ease-out motion-reduce:transition-none ${
                amount === option ? "bg-paper text-ink shadow-segment" : "text-muted hover:text-ink"
              }`}
            >
              {option.toString()} SOL
            </button>
          ))}
        </div>
      </div>

      {failed && !shown ? (
        <ChartState kind="error" action={{ label: "Try again", onClick: retry }} className="mt-4 h-[220px]">
          Past prices did not load, so the shield test cannot run right now.
        </ChartState>
      ) : !shown ? (
        <ChartState kind="loading" className="mt-4 h-[220px]">
          Running the shield through past moments
        </ChartState>
      ) : shown.rows.length === 0 ? (
        <p className="mt-3 text-sm leading-relaxed text-muted">
          No announcement in the last 90 days has full price history yet, so there is nothing to test.
        </p>
      ) : (
        <div aria-busy={loadingAmount || undefined} className={`transition-opacity duration-200 ${loadingAmount ? "opacity-60" : ""}`}>
          <p aria-live="polite" className="mt-3 text-[17px] leading-snug text-ink-2 text-pretty">
            Shielding <span className="font-medium text-ink">{(BigInt(shown.lamports) / SOL).toString()} SOL</span> through{" "}
            {momentsPhrase(shown.rows)} would have sat out{" "}
            <Figure value={Number(shown.totals.swingsAvoidedMicroUsd)} format={money} className="font-medium text-ink" /> of swings,
            for <Figure value={Number(shown.totals.feesMicroUsd)} format={money} className="font-medium text-ink" /> in fees.
          </p>
          <NetLine data={shown} />
          <ul className="mt-4">
            {[...shown.rows].reverse().map((row) => (
              <Row key={row.eventId} row={row} />
            ))}
          </ul>
          {failed && (
            <p role="alert" className="mt-2 text-[13px] text-amber-ink">
              That amount did not load.{" "}
              <button type="button" onClick={retry} className="underline underline-offset-2">
                Try again
              </button>
            </p>
          )}
          <p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-muted">
            Past results, not a promise. Latched {shown.leadMinutes} minutes before each announcement and unlatched{" "}
            {shown.holdAfterMinutes / 60} hours after, as Event Shield does. Prices are Phoenix hourly SOL closes, so each time
            reads the last full hour before it. Fees are today&apos;s {feePercent(shown.feeBps)} on latching and again on
            unlatching.
          </p>
        </div>
      )}
    </div>
  );
}
