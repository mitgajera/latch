"use client";

import { useCallback, useEffect, useState } from "react";
import { LatchCard } from "./latch-card";
import { LatchedView } from "./latched-view";
import { RegionNotice } from "./region-notice";
import { Simulator } from "./simulator";
import { TopBar } from "./top-bar";
import { WalletProvider, useWallet } from "./wallet";
import { api, type AccountSummary, type LatchPreview, type MarketSummary } from "@/lib/client/api";
import { sol, usd } from "@/lib/client/format";

type Account = AccountSummary & { walletLamports: string };

const MARKET_REFRESH_MS = 15_000;
const HISTORY_REFRESH_MS = 60_000;
const ACCOUNT_REFRESH_MS = 30_000;
const SETTLE_READ_DELAY_MS = 4_000;

function useMarketData() {
  const [market, setMarket] = useState<MarketSummary | null>(null);
  const [prices, setPrices] = useState<number[]>([]);
  const [marketDown, setMarketDown] = useState(false);
  useEffect(() => {
    let alive = true;
    const loadMarket = () =>
      api
        .market()
        .then((m) => alive && (setMarket(m), setMarketDown(false)))
        .catch(() => alive && setMarketDown(true));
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
  return { market, prices, marketDown };
}

function LeftoverNotice({ account }: { account: Account }) {
  let text: string;
  if (account.status === "settling") {
    text = `Your last unlatch is finishing. ${usd(account.debtMicroUsd)} in fees is settling, then the rest of your SOL comes back to your wallet.`;
  } else if (account.status === "reserve") {
    text = `${sol(account.reserveLamports, 3)} SOL from your last unlatch is still in your Phoenix account, ready to come back to your wallet.`;
  } else if (account.status === "cash") {
    text = `${usd(account.usdcMicroUsd)} from your last unlatch is still in your Phoenix account as dollars.`;
  } else {
    return null;
  }
  return (
    <p role="status" className="tabular bg-sky px-5 py-2.5 text-sm text-sky-ink lg:px-14">
      {text}
    </p>
  );
}

type AccountState = { address: string; account: Account | null; error: string | null };

function useAccount(address: string | null) {
  const [state, setState] = useState<AccountState | null>(null);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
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
  }, [address, tick]);
  const current = address && state?.address === address ? state : null;
  return { account: current?.account ?? null, error: current?.error ?? null, loading: Boolean(address) && !current, refresh };
}

function Screen() {
  const wallet = useWallet();
  const { market, prices, marketDown } = useMarketData();
  const { account, error, loading, refresh } = useAccount(wallet.address);
  const [locked, setLocked] = useState<{ value: number; sol: number } | null>(null);

  const onPreview = useCallback((preview: LatchPreview | null, lamports: bigint | null) => {
    setLocked(
      preview && lamports
        ? { value: Number(preview.quote.lockedValueMicroUsd) / 1e6, sol: Number(lamports) / 1e9 }
        : null,
    );
  }, []);

  // Phoenix state can trail confirmation slightly, so read the account again a few seconds later too.
  const afterSend = useCallback(() => {
    refresh();
    setTimeout(refresh, SETTLE_READ_DELAY_MS);
  }, [refresh]);

  const price = market?.markPriceMicroUsd ?? null;
  const latched = account?.status === "latched" ? account : null;

  return (
    <>
      <RegionNotice />
      <TopBar priceMicroUsd={price} />
      {(error || marketDown) && (
        <p role="alert" className="bg-amber px-5 py-2.5 text-sm text-amber-ink lg:px-14">
          {error ?? "Phoenix is not responding right now. Numbers may be out of date."}
        </p>
      )}
      {account && <LeftoverNotice account={account} />}
      {loading || (latched && !price) ? (
        <main className="flex-1 px-5 pt-8 lg:px-14 lg:pt-11" aria-busy="true">
          <div className="h-[420px] animate-pulse rounded-[24px] bg-card lg:h-[560px]" aria-label="Loading your account" />
        </main>
      ) : latched && price ? (
        <LatchedView summary={latched} pricesUsd={prices} priceMicroUsd={price} onUnlatched={afterSend} />
      ) : (
        <main className="grid flex-1 grid-cols-1 gap-8 px-5 pt-8 pb-10 lg:grid-cols-[1fr_500px] lg:gap-x-14 lg:gap-y-8 lg:px-14 lg:pt-[52px] lg:pb-11">
          <div className="lg:col-start-1 lg:row-start-1">
            <h1 className="font-display text-[48px] leading-[0.96] font-medium tracking-[-0.04em] sm:text-[64px] lg:text-[88px]">
              Lock the price
              <br />
              of your SOL.
              <br />
              <span className="text-forest">Keep the SOL.</span>
            </h1>
            <p className="mt-4 max-w-[520px] text-base leading-relaxed text-muted lg:mt-5 lg:text-lg">
              Latch holds the dollar value of your SOL steady, usually pays you while it holds, and lets go the moment you ask.
            </p>
          </div>
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <LatchCard
              walletLamports={account ? BigInt(account.walletLamports) : null}
              slippageBps={market?.slippageBps ?? null}
              onPreview={onPreview}
              onLatched={afterSend}
            />
          </div>
          <div className="lg:col-start-1 lg:row-start-2">
            {prices.length > 1 && price && locked ? (
              <Simulator pricesUsd={prices} currentUsd={Number(price) / 1e6} amountSol={locked.sol} lockedValueUsd={locked.value} />
            ) : prices.length > 1 ? (
              <div className="flex h-[260px] items-center justify-center rounded-[24px] bg-card px-6 text-center text-sm text-muted lg:h-[352px]">
                Enter an amount to see how your latch holds up.
              </div>
            ) : (
              <div className="h-[260px] animate-pulse rounded-[24px] bg-card lg:h-[352px]" aria-label="Loading prices" />
            )}
          </div>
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
