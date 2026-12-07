"use client";

import Link from "next/link";
import { PriceChip } from "@/components/price-chip";
import { LogoMark } from "./icons";
import { useMarket, useDayChange } from "./use-market";
import { useMinute } from "./use-live";

const STALE_MS = 90_000;

export function LandingHeader() {
  const { market, at } = useMarket();
  const now = useMinute();
  const price = market?.markPriceMicroUsd ?? null;
  const change = useDayChange(price);
  const stale = at !== null && now !== null ? now - at > STALE_MS : undefined;
  return (
    <nav className="top" id="nav" aria-label="Main">
      <div className="wrap nav-in">
        <Link className="brand" href="/" aria-label="Latch home">
          <LogoMark />
          latch
        </Link>
        <div className="nav-links">
          <a href="#story">How it works</a>
          <a href="#shields">Shields</a>
          <a href="#trust">Safety</a>
          <a href="#next">Next moment</a>
        </div>
        <span className="sp" />
        <span className="nav-chip">
          <PriceChip priceMicroUsd={price} change24hBps={change} stale={price ? (stale ?? false) : undefined} />
        </span>
        <Link className="btn btn-forest btn-sm press" href="/app">
          Open app
        </Link>
      </div>
    </nav>
  );
}
