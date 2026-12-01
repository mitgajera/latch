"use client";

import { Figure, usdFormat } from "./figure";
import { changeDirection, formatChange } from "@/lib/client/change";

const microUsd = usdFormat();
const TITLE = "Live SOL price from Phoenix, updates every 15 seconds";
const STALE_TITLE = "Last known SOL price. Phoenix is not responding, so it may be out of date";
const PLAIN_TITLE = "SOL price from Phoenix";

// A small SOL mark: three slanted bars in a dark disc, drawn here rather than borrowed.
function SolMark() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="size-5 flex-none">
      <circle cx="10" cy="10" r="10" fill="var(--color-ink)" />
      <path d="M7.2 6.4h6.6l-1 1.4H6.2zM6.2 9.3h6.6l1 1.4H7.2zM7.2 12.2h6.6l-1 1.4H6.2z" fill="var(--color-paper)" />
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
