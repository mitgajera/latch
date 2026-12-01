"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type MarketSummary } from "@/lib/client/api";
import { lamportsToUsd, sol, usd } from "@/lib/client/format";
import { fundingPerDayMicroUsd } from "@/lib/latch/funding";
import { afterFailedRefresh, expireIfStale, type MarketState } from "./market-state";
import { annualPercentFromHourlyRate, bpsAsPercent, signedPercent } from "./rate";

const REFRESH_MS = 30_000;
// The worked examples on this page use 10 SOL.
const EXAMPLE_LAMPORTS = 10_000_000_000n;

const MarketContext = createContext<MarketState>({ status: "loading" });

export function MarketProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<MarketState>({ status: "loading" });
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .market()
        .then((market) => alive && setState({ status: "ready", market, fetchedAt: Date.now() }))
        // A failed refresh keeps the last good numbers only while they are recent enough.
        .catch(() => alive && setState((prev) => afterFailedRefresh(prev, Date.now())));
    const tick = () => {
      // Also covers a request that never answers: old figures stop showing as current either way.
      setState((prev) => expireIfStale(prev, Date.now()));
      load();
    };
    load();
    const timer = setInterval(tick, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  return <MarketContext.Provider value={state}>{children}</MarketContext.Provider>;
}

export function useMarketState(): MarketState {
  return useContext(MarketContext);
}

// One live figure: a quiet placeholder while loading, and plain words if Phoenix cannot be reached.
function Live({ pick, fallback }: { pick: (market: MarketSummary) => ReactNode; fallback: string }) {
  const state = useMarketState();
  if (state.status === "ready") return <>{pick(state.market)}</>;
  if (state.status === "error") return <span className="text-muted">{fallback}</span>;
  return (
    <>
      <span className="inline-block h-[0.9em] w-14 animate-pulse rounded bg-line align-[-0.1em]" aria-hidden="true" />
      <span className="sr-only">loading</span>
    </>
  );
}

const UNAVAILABLE = "not available right now";

export function LiveTakerFee() {
  return <Live pick={(m) => bpsAsPercent(m.takerFeeBps)} fallback={UNAVAILABLE} />;
}

export function LiveTakerFeeBps() {
  return <Live pick={(m) => `${BigInt(m.takerFeeBps)} basis points`} fallback={UNAVAILABLE} />;
}

export function LiveExampleFee() {
  return (
    <Live
      pick={(m) => {
        const value = lamportsToUsd(EXAMPLE_LAMPORTS, BigInt(m.markPriceMicroUsd));
        return usd((value * BigInt(m.takerFeeBps) + 9_999n) / 10_000n);
      }}
      fallback={UNAVAILABLE}
    />
  );
}

export function LiveSlippage() {
  return <Live pick={(m) => bpsAsPercent(m.slippageBps)} fallback={UNAVAILABLE} />;
}

export function LiveBuilderFee() {
  return (
    <Live
      pick={(m) => (BigInt(m.builderFeeBps) === 0n ? "None" : bpsAsPercent(m.builderFeeBps))}
      fallback={UNAVAILABLE}
    />
  );
}

export function LiveBuilderFeeNote() {
  return (
    <Live
      pick={(m) =>
        BigInt(m.builderFeeBps) === 0n
          ? "Latch charges nothing of its own today."
          : `Latch adds ${bpsAsPercent(m.builderFeeBps)} on top of Phoenix's fee, each way.`
      }
      fallback="Any fee of Latch's own is shown in the review before you sign."
    />
  );
}

export function LiveMinimum() {
  return <Live pick={(m) => `${sol(m.minimumLamports, 2)} SOL`} fallback="a small minimum" />;
}

export function LiveRoomLeft() {
  return <Live pick={(m) => `${sol(m.globalHeadroomLamports, 0)} SOL`} fallback={UNAVAILABLE} />;
}

export function LiveAnnualRate() {
  return <Live pick={(m) => signedPercent(annualPercentFromHourlyRate(m.hourlyFundingRate))} fallback="Unavailable" />;
}

export function LiveExamplePerDay() {
  return (
    <Live
      pick={(m) =>
        usd(fundingPerDayMicroUsd(EXAMPLE_LAMPORTS, BigInt(m.markPriceMicroUsd), BigInt(m.hourlyFundingRate)), {
          sign: true,
        })
      }
      fallback="Unavailable"
    />
  );
}

export function LiveDirection() {
  return (
    <Live
      pick={(m) => {
        // A rate that rounds to 0.0% a year is shown as about zero, matching the figure beside it.
        if (signedPercent(annualPercentFromHourlyRate(m.hourlyFundingRate)) === signedPercent(0)) {
          return "Right now the rate is about zero, so a latch would earn or pay almost nothing.";
        }
        return BigInt(m.hourlyFundingRate) < 0n
          ? "Right now the rate is negative, so a latch would pay a little each hour."
          : "Right now the rate is positive, so a latch would earn a little each hour.";
      }}
      fallback="The app shows whether a latch would earn or pay right now."
    />
  );
}

export function LivePrice() {
  return <Live pick={(m) => usd(m.markPriceMicroUsd)} fallback={UNAVAILABLE} />;
}
