"use client";

import { useId } from "react";
import { Figure, usdFormat } from "./figure";
import { changeDirection, formatChange } from "@/lib/client/change";

const microUsd = usdFormat();
const TITLE = "Live SOL price from Phoenix, updates every 15 seconds";
const STALE_TITLE = "Last known SOL price. Phoenix is not responding, so it may be out of date";
const PLAIN_TITLE = "SOL price from Phoenix";

// The Solana logomark in its brand gradient, on a black disc as the coin icon.
function SolMark() {
  const gradient = `sol-${useId()}`;
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="relative size-[22px] flex-none">
      <circle cx="10" cy="10" r="10" fill="#000" />
      <svg x="4.6" y="5.7" width="10.8" height="8.6" viewBox="0 0 397.7 311.7">
        <defs>
          <linearGradient id={gradient} x1="360.88" y1="351.46" x2="141.21" y2="-69.29" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#00FFA3" />
            <stop offset="1" stopColor="#DC1FFF" />
          </linearGradient>
        </defs>
        <g fill={`url(#${gradient})`}>
          <path d="M64.6 237.9c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1z" />
          <path d="M64.6 3.8C67.1 1.4 70.4 0 73.8 0h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1z" />
          <path d="M333.1 120.1c-2.4-2.4-5.7-3.8-9.2-3.8H6.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7c2.4 2.4 5.7 3.8 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1z" />
        </g>
      </svg>
    </svg>
  );
}

// The live SOL price in the top bar. The price rolls only the digits that change, a quiet dot on
// the mark says it is live, and the day's move sits beside it in the meaning colours (mint up,
// amber down) where there is room. Until the first price arrives it holds its shape as a skeleton.
// `stale` says how fresh the price is. false: the page saw its latest poll succeed, so the chip
// says live. true: Phoenix is not answering, so the dot stills and the price is the last known one.
// Left out: freshness is unknown, so the chip shows the price without claiming it is live.
export function PriceChip({
  priceMicroUsd,
  change24hBps = null,
  stale,
}: {
  priceMicroUsd: string | null;
  change24hBps?: number | null;
  stale?: boolean;
}) {
  if (!priceMicroUsd) {
    return (
      // Not a live region: it mounts already filled, so it would either stay silent or speak on every
      // page load. The same size as the loaded chip keeps it from shifting when the price lands.
      <span className="flex h-[38px] items-center gap-2 rounded-full bg-paper pr-3 pl-[5px] shadow-pill">
        <span className="size-7 flex-none rounded-full bg-card" />
        <span className="h-3 w-14 animate-pulse rounded-full bg-line motion-reduce:animate-none" />
        <span className="sr-only">Loading the SOL price</span>
      </span>
    );
  }

  const live = stale === false;
  const direction = change24hBps === null ? "flat" : changeDirection(change24hBps);
  const up = direction === "up";
  const down = direction === "down";
  return (
    <span
      title={live ? TITLE : stale ? STALE_TITLE : PLAIN_TITLE}
      className="flex h-[38px] items-center gap-2 rounded-full bg-paper px-[5px] text-sm shadow-pill"
    >
      <span className="relative grid size-7 flex-none place-items-center">
        {stale !== undefined && (
          <span
            aria-hidden="true"
            className={`absolute inset-0 rounded-full ${live ? "opacity-55 shadow-[inset_0_0_0_1.5px_var(--color-live)] motion-safe:animate-live" : "shadow-[inset_0_0_0_1.5px_var(--color-decor)]"}`}
          />
        )}
        <SolMark />
      </span>
      <span className="sr-only">
        {live ? "SOL price, live from Phoenix: " : stale ? "SOL price, last known, Phoenix is not responding: " : "SOL price from Phoenix: "}
      </span>
      <Figure value={Number(priceMicroUsd)} format={microUsd} animate="roll" className={`font-semibold tracking-[-0.01em] text-ink ${change24hBps === null ? "pr-2" : ""}`} />
      {change24hBps !== null && (
        <span
          className={`inline-flex h-7 items-center gap-1 rounded-full pr-2.5 pl-2 text-[12.5px] leading-none font-semibold tabular-nums ${
            up ? "bg-mint text-mint-ink" : down ? "bg-amber text-amber-ink" : "bg-card text-muted"
          }`}
        >
          {direction !== "flat" && (
            <svg viewBox="0 0 10 10" aria-hidden="true" className={`size-2.5 flex-none fill-current ${up ? "rotate-180" : ""}`}>
              <path d="M5 7.6 1.4 2.6h7.2z" />
            </svg>
          )}
          <span aria-hidden="true">{formatChange(Math.abs(change24hBps)).replace("+", "")}</span>
          <span className="sr-only">
            , {up ? "up" : down ? "down" : "flat"} {formatChange(Math.abs(change24hBps)).replace("+", "")} over 24 hours
          </span>
        </span>
      )}
    </span>
  );
}
