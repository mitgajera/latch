"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { Figure, usdFormat } from "./figure";
import { ChartState } from "./state-panel";
import { panel } from "./kit";
import styles from "./shield-backtest.module.css";
import { fetchBacktest, feePercent, momentsPhrase, type BacktestJson, type BacktestRowJson } from "@/lib/client/backtest";
import { usd } from "@/lib/client/format";

const SOL = 1_000_000_000n;
const AMOUNT = 1n;
const monthFormat = new Intl.DateTimeFormat("en-US", { month: "short" });
const dayMonth = (at: number) => `${new Date(at).getDate()} ${monthFormat.format(at)}`;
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
  return { data, failed, retry };
}

const abs = (value: bigint) => (value < 0n ? -value : value);

// One moment: the swing the shield sat out. Forest when it kept more than SOL alone, amber when SOL
// alone would have done better.
function Row({ row, widest, index }: { row: BacktestRowJson; widest: bigint; index: number }) {
  const swing = BigInt(row.swingMicroUsd);
  const share = widest > 0n ? Number((abs(swing) * 1000n) / widest) / 10 : 0;
  const missed = swing < 0n;
  return (
    <li className="grid grid-cols-[74px_52px_minmax(0,1fr)] items-center gap-3 border-t border-line py-[9px] first:border-t-0 lg:grid-cols-[1fr_auto] lg:gap-x-3 lg:gap-y-3 lg:border-t-0 lg:border-l lg:px-5 lg:pt-1 lg:pb-1.5 lg:[grid-template-areas:'ev_amt'_'bar_bar'] lg:first:border-l-0 lg:first:pl-0 lg:last:pr-0">
      <span className="grid leading-[1.15] lg:[grid-area:ev]">
        <b className="text-sm leading-[1.15] font-semibold">{row.kind === "rates" ? "Fed" : "CPI"}</b>
        <small className="text-[11.5px] leading-[1.15] text-muted">{dayMonth(row.at)}</small>
      </span>
      <span
        className={`tabular text-right text-sm font-semibold lg:self-end lg:font-display lg:text-xl lg:leading-none lg:font-medium lg:[grid-area:amt] ${missed ? "text-amber-ink" : ""}`}
      >
        {usd(abs(swing))}
        <span className="sr-only">{missed ? ", which SOL alone would have gained" : ", kept by the shield"}</span>
      </span>
      <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-[9px] bg-card lg:[grid-area:bar]">
        <i
          style={{ "--w": `${share}%`, animationDelay: `${index * 70 + 200}ms` } as CSSProperties}
          className={`block h-full w-(--w) origin-left rounded-[9px] ${styles.bar} ${
            missed ? "bg-linear-to-r from-amber to-amber-ink/70" : "bg-linear-to-r from-forest-soft to-forest"
          }`}
        />
      </span>
    </li>
  );
}

// "Would it have helped?": 1 SOL shielded through every rate decision and inflation report in the
// last 90 days, from real Phoenix hourly prices and the same window Event Shield uses.
export function ShieldBacktest() {
  const { data, failed, retry } = useBacktest(AMOUNT);
  const rows = data ? [...data.rows].sort((a, b) => a.at - b.at) : [];
  const widest = rows.reduce((most, row) => (abs(BigInt(row.swingMicroUsd)) > most ? abs(BigInt(row.swingMicroUsd)) : most), 0n);

  return (
    <section aria-labelledby="backtest-title" className={`${panel} lift`}>
      <div className="mb-3 flex items-start justify-between gap-2.5">
        <div>
          <h2 id="backtest-title" className="font-display text-[17px] leading-tight font-medium tracking-[-0.015em]">
            Would it have helped?
          </h2>
          <p className="mt-[3px] text-[13px] text-muted">
            {data && rows.length
              ? `${AMOUNT.toString()} SOL shielded through ${momentsPhrase(rows)}`
              : `${AMOUNT.toString()} SOL shielded through the last 90 days`}
          </p>
        </div>
        {data && rows.length > 0 && (
          <div className="grid justify-items-end text-right">
            <Figure
              value={Number(data.totals.swingsAvoidedMicroUsd)}
              format={money}
              animate="enter"
              cents="small"
              className="font-display text-[28px] leading-none font-medium tracking-[-0.02em] text-forest"
            />
            <small className="mt-[3px] text-[11.5px] text-muted">
              of swings sat out, for <span className="tabular">{usd(data.totals.feesMicroUsd)}</span> in fees
            </small>
          </div>
        )}
      </div>

      {failed && !data ? (
        <ChartState kind="error" action={{ label: "Try again", onClick: retry }} className="h-[160px]">
          Past prices did not load, so the shield test cannot run right now.
        </ChartState>
      ) : !data ? (
        <ChartState kind="loading" className="h-[160px]">
          Running the shield through past moments
        </ChartState>
      ) : rows.length === 0 ? (
        <p className="text-sm leading-relaxed text-muted">No announcement in the last 90 days has full price history yet, so there is nothing to test.</p>
      ) : (
        <ol
          aria-label={`Past results, not a promise. Latched ${data.leadMinutes} minutes before each announcement and unlatched ${data.holdAfterMinutes / 60} hours after, with ${feePercent(data.feeBps)} fees each way.`}
          className="mt-1 grid lg:auto-cols-fr lg:grid-flow-col"
        >
          {rows.map((row, i) => (
            <Row key={row.eventId} row={row} widest={widest} index={i} />
          ))}
        </ol>
      )}
    </section>
  );
}
