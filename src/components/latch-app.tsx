"use client";

import { useCallback, useEffect, useState } from "react";
import { LatchCard } from "./latch-card";
import { LatchedView } from "./latched-view";
import { RegionNotice } from "./region-notice";
import { Simulator } from "./simulator";
import { TopBar } from "./top-bar";
import { WalletProvider, useWallet } from "./wallet";
import { api, type AccountSummary, type LatchPreview, type MarketSummary } from "@/lib/client/api";

type Account = AccountSummary & { walletLamports: string };

const MARKET_REFRESH_MS = 15_000;
const HISTORY_REFRESH_MS = 60_000;
const ACCOUNT_REFRESH_MS = 30_000;

function useMarketData() {
  const [market, setMarket] = useState<MarketSummary | null>(null);
  const [prices, setPrices] = useState<number[]>([]);
  useEffect(() => {
    let alive = true;
    const loadMarket = () => api.market().then((m) => alive && setMarket(m)).catch(() => {});
    const loadHistory = () =>
      api.history().then((h) => alive && setPrices(h.points.map(([, p]) => Number(p) / 1e6))).catch(() => {});
    loadMarket();
    loadHistory();
    const timers = [setInterval(loadMarket, MARKET_REFRESH_MS), setInterval(loadHistory, HISTORY_REFRESH_MS)];
    return () => {
      alive = false;
      timers.forEach(clearInterval);
    };
  }, []);
  return { market, prices };
}

type AccountState = { address: string; account: Account | null; error: string | null };

function useAccount(address: string | null) {
  const [state, setState] = useState<AccountState | null>(null);
  useEffect(() => {
    if (!address) return;
    let alive = true;
    const load = () =>
      api
        .account(address)
        .then((account) => alive && setState({ address, account, error: null }))
        .catch((e: Error) => alive && setState((prev) => ({ address, account: prev?.address === address ? prev.account : null, error: e.message })));
    load();
    const timer = setInterval(load, ACCOUNT_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [address]);
  const current = address && state?.address === address ? state : null;
  return { account: current?.account ?? null, error: current?.error ?? null, loading: Boolean(address) && !current };
}

function Screen() {
  const wallet = useWallet();
  const { market, prices } = useMarketData();
  const { account, error, loading } = useAccount(wallet.address);
  const [locked, setLocked] = useState<{ value: number; sol: number } | null>(null);

  const onPreview = useCallback((preview: LatchPreview | null, lamports: bigint | null) => {
    setLocked(
      preview && lamports
        ? { value: Number(preview.quote.lockedValueMicroUsd) / 1e6, sol: Number(lamports) / 1e9 }
        : null,
    );
  }, []);

  const price = market?.markPriceMicroUsd ?? null;
  const latched = account?.status === "latched" ? account : null;

  return (
    <>
      <RegionNotice />
      <TopBar priceMicroUsd={price} />
      {error && (
        <p role="alert" className="bg-amber px-14 py-2.5 text-sm text-amber-ink">
          {error}
        </p>
      )}
      {loading || (latched && (!price || prices.length < 2)) ? (
        <main className="flex-1 px-14 pt-11" aria-busy="true">
          <div className="h-[560px] animate-pulse rounded-[24px] bg-card" aria-label="Loading your account" />
        </main>
      ) : latched && price ? (
        <LatchedView summary={latched} pricesUsd={prices} priceMicroUsd={price} />
      ) : (
        <main className="grid flex-1 grid-cols-[1fr_500px] gap-14 px-14 pt-[52px] pb-11">
          <div>
            <h1 className="font-display text-[88px] leading-[0.96] font-medium tracking-[-0.04em]">
              Lock the price
              <br />
              of your SOL.
              <br />
              <span className="text-forest">Keep the SOL.</span>
            </h1>
            <p className="mt-5 max-w-[520px] text-lg leading-relaxed text-muted">
              Latch holds the dollar value of your SOL steady, pays you while it holds, and lets go the moment you ask.
            </p>
            <div className="mt-8">
              {prices.length > 1 && locked ? (
                <Simulator pricesUsd={prices} amountSol={locked.sol} lockedValueUsd={locked.value} />
              ) : (
                <div className="h-[352px] animate-pulse rounded-[24px] bg-card" aria-label="Loading prices" />
              )}
            </div>
          </div>
          <LatchCard
            walletLamports={account ? BigInt(account.walletLamports) : null}
            slippageBps={market?.slippageBps ?? null}
            onPreview={onPreview}
          />
        </main>
      )}
    </>
  );
}

export function LatchApp() {
  return (
    <WalletProvider>
      <Screen />
    </WalletProvider>
  );
}
