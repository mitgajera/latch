"use client";

import { useCallback, useEffect, useState } from "react";
import { ChartState } from "./state-panel";
import { api } from "@/lib/client/api";
import type { BriefingJson, OutcomeJson, StatementJson } from "@/lib/client/briefing";
import { changeDirection, formatChange } from "@/lib/client/change";
import { recentEvents } from "@/lib/events/calendar";
import { averageSwingBps, moveAround, MOVE_SPAN_MS, type EventMove } from "@/lib/events/moves";

const DAY = 86_400_000;
const LOOKBACK_MS = 90 * DAY;
const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

type Points = [number, bigint][];

function usePriceHistory() {
  const [points, setPoints] = useState<Points | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    api
      .history("90d")
      .then((history) => {
        if (!alive) return;
        setPoints(history.points.map(([time, price]): [number, bigint] => [time, BigInt(price)]));
        setFailed(false);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [attempt]);
  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);
  return { points, failed, retry };
}

// SOL across the two days around an announcement, with a mark where it landed.
function Spark({ move }: { move: EventMove }) {
  const W = 96;
  const H = 30;
  const prices = move.window.map(([, price]) => Number(price));
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const span = high - low || 1;
  const start = move.event.at - MOVE_SPAN_MS;
  const x = (time: number) => ((time - start) / (2 * MOVE_SPAN_MS)) * W;
  const y = (price: number) => H - 3 - ((price - low) / span) * (H - 6);
  const line = move.window.map(([time, price]) => `${x(time).toFixed(1)},${y(Number(price)).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className="h-[30px] w-24 flex-none overflow-visible">
      <line x1={W / 2} x2={W / 2} y1={0} y2={H} stroke="var(--color-line)" strokeDasharray="2 3" />
      <polyline points={line} fill="none" stroke="var(--color-ink-2)" strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

const linkClass = "underline decoration-line underline-offset-2 hover:decoration-ink";

function MoveRow({ move, outcome, statement }: { move: EventMove; outcome?: OutcomeJson; statement?: StatementJson }) {
  const direction = changeDirection(move.swingBps);
  const tone = direction === "up" ? "bg-mint text-mint-ink" : direction === "down" ? "bg-amber text-amber-ink" : "bg-card text-ink";
  const spoken = direction === "flat" ? "barely moved" : `moved ${direction} as much as ${formatChange(move.swingBps).slice(1)}`;
  return (
    <li className="flex items-center gap-3 border-t border-line py-3 first:border-t-0">
      <div className="min-w-0 flex-1">
        <div className="tabular text-[13px] text-muted">{dateFormat.format(move.event.at)}</div>
        <div className="truncate text-[15px] font-medium">{move.event.kind === "rates" ? "Rate decision" : "Inflation report"}</div>
        {(outcome || statement) && (
          <p className="mt-0.5 text-[13px] leading-snug text-muted">
            {outcome && (
              <>
                {outcome.text}.{" "}
                <a href={outcome.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  Kalshi<span className="sr-only"> result (opens in a new tab)</span>
                </a>
              </>
            )}
            {outcome && statement && <span aria-hidden="true"> · </span>}
            {statement && (
              <a href={statement.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
                Fed statement<span className="sr-only"> (opens in a new tab)</span>
              </a>
            )}
          </p>
        )}
      </div>
      <Spark move={move} />
      <span className={`tabular w-[68px] flex-none rounded-full py-1 text-center text-[13px] font-medium ${tone}`}>
        <span aria-hidden="true">{formatChange(move.swingBps)}</span>
        <span className="sr-only">SOL {spoken} within a day</span>
      </span>
    </li>
  );
}

// How far SOL moved within a day of each announcement in the last 90 days, from Phoenix prices.
export function EventMoves({ now, briefing }: { now: number | null; briefing: BriefingJson }) {
  const { points, failed, retry } = usePriceHistory();
  const moves =
    now === null || !points
      ? []
      : recentEvents(now, LOOKBACK_MS, MOVE_SPAN_MS).flatMap((event) => moveAround(event, points) ?? []);
  const average = averageSwingBps(moves);

  return (
    <div className="rounded-[24px] bg-paper p-5 shadow-card sm:rounded-[28px] sm:p-[26px]">
      <h3 className="font-display text-[22px] leading-tight font-medium tracking-[-0.02em]">How SOL moved last time</h3>
      {failed ? (
        <ChartState kind="error" action={{ label: "Try again", onClick: retry }} className="mt-4 h-[220px]">
          SOL prices did not load, so past moves cannot be shown right now.
        </ChartState>
      ) : now === null || !points ? (
        <ChartState kind="loading" className="mt-4 h-[220px]">
          Loading past moves
        </ChartState>
      ) : average === null ? (
        <p className="mt-3 text-sm leading-relaxed text-muted">There is not enough price history to show past moves yet.</p>
      ) : (
        <>
          <p className="mt-3 flex items-baseline gap-2.5">
            <span className="tabular font-display text-[44px] leading-none font-medium tracking-[-0.04em]">
              {formatChange(average).slice(1)}
            </span>
            <span className="text-sm leading-snug text-muted">
              typical swing within a day of these announcements, last 90 days
            </span>
          </p>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            On $1,000 of SOL, that is about{" "}
            <span className="tabular font-medium text-ink">${Math.round(average / 10)}</span> either way in a day. A latch holds
            your dollar value through moves like these.
          </p>
          <ul className="mt-4">
            {moves.map((move) => (
              <MoveRow
                key={move.event.id}
                move={move}
                outcome={briefing.outcomes.find((o) => o.eventId === move.event.id)}
                statement={briefing.statements.find((s) => s.eventId === move.event.id)}
              />
            ))}
          </ul>
          <p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-muted">
            Largest move from the price when each one landed, from Phoenix 4 hour SOL prices. Past moves do not predict
            future ones.
          </p>
        </>
      )}
    </div>
  );
}
