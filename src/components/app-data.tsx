"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useWallet } from "./wallet";
import { api, type AccountSummary, type MarketSummary, type StakingSummary } from "@/lib/client/api";
import { change24hBps } from "@/lib/client/change";

export type Account = AccountSummary & { walletLamports: string };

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

type AccountState = { address: string; account: Account | null; error: string | null };

// `held` pauses the background refresh, so a done step the user is reading is not switched away when
// the account flips to latched or unlatched. An explicit refresh still loads.
function useAccount(address: string | null, held: boolean) {
  const [state, setState] = useState<AccountState | null>(null);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const heldRef = useRef(held);
  // Bumped when a hold starts, so a background poll already in flight when the done step appeared is
  // dropped when it lands instead of switching the screen.
  const pollRound = useRef(0);
  useEffect(() => {
    heldRef.current = held;
    if (held) pollRound.current += 1;
  }, [held]);
  useEffect(() => {
    if (!address) return;
    let alive = true;
    const load = (background: boolean) => {
      const round = pollRound.current;
      const stale = () => !alive || (background && (heldRef.current || round !== pollRound.current));
      return api
        .account(address)
        .then((account) => {
          if (!stale()) setState({ address, account, error: null });
        })
        .catch((e: Error) => {
          if (!stale()) setState((prev) => ({ address, account: prev?.address === address ? prev.account : null, error: e.message }));
        });
    };
    void load(false);
    const timer = setInterval(() => {
      if (!heldRef.current) void load(true);
    }, ACCOUNT_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [address, tick]);
  const current = address && state?.address === address ? state : null;
  return { account: current?.account ?? null, error: current?.error ?? null, loading: Boolean(address) && !current, refresh };
}

// The wallet's staked SOL. Read again whenever the account is, so both move together after a send.
function useStaking(address: string | null, round: number) {
  const [state, setState] = useState<{ address: string; summary: StakingSummary | null; failed: boolean } | null>(null);
  useEffect(() => {
    if (!address) return;
    let alive = true;
    const load = () =>
      api
        .staking(address)
        .then((summary) => alive && setState({ address, summary, failed: false }))
        .catch(() => alive && setState((prev) => ({ address, summary: prev?.address === address ? prev.summary : null, failed: true })));
    void load();
    const timer = setInterval(load, ACCOUNT_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [address, round]);
  const current = address && state?.address === address ? state : null;
  return { summary: current?.summary ?? null, failed: current?.failed ?? false };
}

interface AppData {
  market: MarketSummary | null;
  price: string | null;
  prices: number[];
  marketDown: boolean;
  change24hBps: number | null;
  account: Account | null;
  accountError: string | null;
  accountLoading: boolean;
  staking: { summary: StakingSummary | null; failed: boolean };
  refresh: () => void;
  // After a latch, unlatch or settle: read again now and once more a few seconds later.
  afterSend: () => void;
  // True while a latch or unlatch done step is on screen.
  holding: boolean;
  setHolding: (holding: boolean) => void;
}

const AppDataContext = createContext<AppData | null>(null);

// Market, account and staking reads shared by every app tab, so moving between tabs keeps them.
export function AppDataProvider({ children }: { children: ReactNode }) {
  const wallet = useWallet();
  const { market, prices, marketDown } = useMarketData();
  const [holding, setHolding] = useState(false);
  const { account, error, loading, refresh: refreshAccount } = useAccount(wallet.address, holding);
  const [stakeRound, setStakeRound] = useState(0);
  const { summary: stakingSummary, failed: stakingFailed } = useStaking(wallet.address, stakeRound);
  const refresh = useCallback(() => {
    refreshAccount();
    setStakeRound((n) => n + 1);
  }, [refreshAccount]);
  // Phoenix state can trail confirmation slightly, so read the account again a few seconds later too.
  const afterSend = useCallback(() => {
    setHolding(false);
    refresh();
    setTimeout(refresh, SETTLE_READ_DELAY_MS);
  }, [refresh]);
  const price = market?.markPriceMicroUsd ?? null;
  const value = useMemo<AppData>(
    () => ({
      market,
      price,
      prices,
      marketDown,
      change24hBps: change24hBps(prices, price),
      account,
      accountError: error,
      accountLoading: loading,
      staking: { summary: stakingSummary, failed: stakingFailed },
      refresh,
      afterSend,
      holding,
      setHolding,
    }),
    [market, price, prices, marketDown, account, error, loading, stakingSummary, stakingFailed, refresh, afterSend, holding],
  );
  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppData {
  const data = useContext(AppDataContext);
  if (!data) throw new Error("useAppData needs AppDataProvider");
  return data;
}
