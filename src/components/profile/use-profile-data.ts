"use client";

import { useEffect, useState } from "react";
import { fetchActivity, type ActivityEntry } from "@/app/app/activity/activity-api";
import { api, type AccountSummary } from "@/lib/client/api";

const MARKET_REFRESH_MS = 30_000;
// The summary reads at most this many pages of 25 transactions, so a long history stays quick.
export const HISTORY_PAGE_LIMIT = 8;

export type Account = AccountSummary & { walletLamports: string };

export type Loadable<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; value: T };

export function usePrice(): string | null {
  const [price, setPrice] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .market()
        .then((m) => alive && setPrice(m.markPriceMicroUsd))
        .catch(() => {});
    load();
    const timer = setInterval(load, MARKET_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  return price;
}

// Mount with `key={address}` so a new wallet starts from loading and never shows the last one's data.
export function useAccount(address: string): [Loadable<Account>, () => void] {
  const [state, setState] = useState<Loadable<Account>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    api
      .account(address)
      .then((value) => alive && setState({ status: "ready", value }))
      .catch((e: Error) => alive && setState({ status: "error", message: e.message }));
    return () => {
      alive = false;
    };
  }, [address, attempt]);
  const retry = () => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  };
  return [state, retry];
}

export interface History {
  entries: ActivityEntry[];
  // True when older transactions exist beyond what was read.
  partial: boolean;
}

export function useHistory(address: string): [Loadable<History>, () => void] {
  const [state, setState] = useState<Loadable<History>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      const entries: ActivityEntry[] = [];
      let before: string | null = null;
      for (let page = 0; page < HISTORY_PAGE_LIMIT; page += 1) {
        const result = await fetchActivity(address, before, controller.signal);
        entries.push(...result.entries);
        before = result.nextBefore;
        if (!before) break;
      }
      return { entries, partial: before !== null };
    })()
      .then((value) => setState({ status: "ready", value }))
      .catch((e: Error) => {
        if (!controller.signal.aborted) setState({ status: "error", message: e.message });
      });
    return () => controller.abort();
  }, [address, attempt]);
  const retry = () => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  };
  return [state, retry];
}
