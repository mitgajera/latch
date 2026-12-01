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
    <svg viewBox="0 0 20 20" aria-hidden="true" className="size-5 flex-none">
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
      // page load. The same padding as the loaded chip keeps it from shifting when the price lands.
      <span className="flex h-10 items-center gap-2 rounded-full bg-card pr-3 pl-2">
        <span className="size-5 flex-none rounded-full bg-line" />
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
    <span title={live ? TITLE : stale ? STALE_TITLE : PLAIN_TITLE} className="flex h-10 items-center gap-2 rounded-full bg-card pr-3 pl-2 text-[13px]">
      <span className="relative flex-none">
        <SolMark />
        {stale !== undefined && (
          <span
            aria-hidden="true"
            className={`absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-card ${live ? "bg-live motion-safe:animate-live" : "bg-decor"}`}
          />
        )}
      </span>
      <span className="sr-only">
        {live ? "SOL price, live from Phoenix: " : stale ? "SOL price, last known, Phoenix is not responding: " : "SOL price from Phoenix: "}
      </span>
      {/* Named in words too: a touch screen never shows the title, and the mark alone is not a label. */}
      <span className="flex items-baseline gap-1">
        <span aria-hidden="true" className="text-muted">
          SOL
        </span>
        <Figure value={Number(priceMicroUsd)} format={microUsd} animate="roll" className="font-medium text-ink" />
      </span>
      {change24hBps !== null && (
        <span
          className={`hidden h-5 items-center rounded-full px-1.5 text-[12px] font-medium tabular-nums sm:inline-flex ${
            up ? "bg-mint text-mint-ink" : down ? "bg-amber text-amber-ink" : "bg-line text-muted"
          }`}
        >
          <span aria-hidden="true">{formatChange(change24hBps)}</span>
          <span className="sr-only">
            , {up ? "up" : down ? "down" : "flat"} {formatChange(Math.abs(change24hBps)).replace("+", "")} over 24 hours
          </span>
        </span>
      )}
    </span>
  );
}
