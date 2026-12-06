"use client";

import { ProtectedMoments } from "@/components/protected-moments";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { BottomNav } from "@/components/bottom-nav";
import { TopBar } from "@/components/top-bar";
import { WalletProvider, useWallet } from "@/components/wallet";
import { api, type AccountSummary } from "@/lib/client/api";
import { abs, sol, usd } from "@/lib/client/format";
import {
  fetchActivity,
  groupByDay,
  labelOf,
  matchesFilter,
  timeLabel,
  type ActivityEntry,
  type ActivityFilter,
  type ActivityKind,
} from "./activity-api";

const MARKET_REFRESH_MS = 30_000;

const FILTERS: { id: ActivityFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "latches", label: "Latches" },
  { id: "unlatches", label: "Unlatches" },
];

// In development only, `?as=<address>` previews any wallet's public history without signing in.
function subscribeNever() {
  return () => {};
}
function usePreviewAddress(): string | null {
  return useSyncExternalStore(
    subscribeNever,
    () => (process.env.NODE_ENV === "development" ? new URLSearchParams(window.location.search).get("as") : null),
    () => null,
  );
}

// The latest SOL price and whether the last poll failed, so the top bar never calls an old price live.
function usePrice() {
  const [price, setPrice] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .market()
        .then((m) => {
          if (!alive) return;
          setPrice(m.markPriceMicroUsd);
          setStale(false);
        })
        .catch(() => alive && setStale(true));
    load();
    const timer = setInterval(load, MARKET_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  return { price, stale };
}

function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-[18px] flex-none"
    >
      {children}
    </svg>
  );
}

const KIND_ICON: Record<ActivityKind, ReactNode> = {
  latch: (
    <Glyph>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Glyph>
  ),
  unlatch: (
    <Glyph>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 7.6-1.7" />
    </Glyph>
  ),
  returned: (
    <Glyph>
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </Glyph>
  ),
  setup: (
    <Glyph>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c1-3.5 3.7-5.5 7-5.5s6 2 7 5.5" />
    </Glyph>
  ),
  other: (
    <Glyph>
      <circle cx="6" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="18" cy="12" r="1" />
    </Glyph>
  ),
};

const KIND_TONE: Record<ActivityKind, string> = {
  latch: "bg-mint text-mint-ink",
  unlatch: "bg-sky text-sky-ink",
  returned: "bg-sky text-sky-ink",
  setup: "bg-card text-ink-2",
  other: "bg-card text-ink-2",
};

function amountText(entry: ActivityEntry): string | null {
  const lamports = abs(entry.lamports);
  if (!entry.ok || entry.kind === "setup" || lamports === 0n) return null;
  // Small moves get more decimals rather than rounding down to 0.000.
  const decimals = lamports >= 1_000_000n ? 3 : lamports >= 1_000n ? 6 : 9;
  const amount = `${sol(lamports, decimals)} SOL`;
  return BigInt(entry.lamports) < 0n ? `+${amount}` : amount;
}

function Row({ entry }: { entry: ActivityEntry }) {
  const amount = amountText(entry);
  return (
    <li className="flex items-center gap-3 py-3.5 sm:gap-4">
      <span
        className={`flex size-10 flex-none items-center justify-center rounded-full ${entry.ok ? KIND_TONE[entry.kind] : "bg-amber text-amber-ink"}`}
      >
        {KIND_ICON[entry.kind]}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium">{labelOf(entry.kind)}</p>
        <p className="tabular text-[13px] text-muted">
          {timeLabel(entry.time)}
          {!entry.ok && <span className="text-amber-ink">{entry.time === null ? "" : " · "}Did not go through</span>}
        </p>
      </div>
      {amount && (
        <span className={`tabular text-right text-[15px] font-medium ${amount.startsWith("+") ? "text-forest" : ""}`}>
          {amount}
        </span>
      )}
      <a
        href={`https://solscan.io/tx/${entry.signature}`}
        target="_blank"
        rel="noreferrer"
        aria-label={`${labelOf(entry.kind)}${entry.time === null ? "" : ` at ${timeLabel(entry.time)}`}${amount ? `, ${amount}` : ""}: view on Solscan`}
        className="flex size-9 flex-none items-center justify-center rounded-full text-muted hover:bg-card hover:text-ink"
      >
        <Glyph>
          <path d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4" />
        </Glyph>
      </a>
    </li>
  );
}

function Skeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading your activity" className="mt-6">
      <div className="h-4 w-20 animate-pulse rounded bg-card" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-4 py-3.5">
          <div className="size-10 animate-pulse rounded-full bg-card" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-32 animate-pulse rounded bg-card" />
            <div className="h-3 w-16 animate-pulse rounded bg-card" />
          </div>
          <div className="h-4 w-20 animate-pulse rounded bg-card" />
        </div>
      ))}
    </div>
  );
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="mt-6 flex flex-col items-center gap-4 rounded-[24px] bg-card px-6 py-12 text-center text-[15px] text-muted">
      {children}
    </div>
  );
}

function Earned({ address }: { address: string }) {
  // Kept with the address it was read for, so another wallet's earnings never show, even when
  // the read for the new address fails.
  const [loaded, setLoaded] = useState<{ address: string; account: AccountSummary } | null>(null);
  useEffect(() => {
    let alive = true;
    api
      .account(address)
      .then((account) => alive && setLoaded({ address, account }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [address]);
  const account = loaded?.address === address ? loaded.account : null;
  if (account?.status !== "latched") return null;
  return (
    <div className="rounded-2xl bg-mint px-4 py-3 text-mint-ink">
      <p className="text-[13px]">Earned so far</p>
      <p className="tabular font-display text-2xl font-medium tracking-[-0.02em]">
        {usd(account.unsettledFundingMicroUsd, { sign: true })}
      </p>
    </div>
  );
}

type ListState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; entries: ActivityEntry[]; nextBefore: string | null };

function ActivityList({ address }: { address: string }) {
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [more, setMore] = useState<{ loading: boolean; error: string | null }>({ loading: false, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchActivity(address, null, controller.signal)
      .then((page) => setState({ status: "ready", entries: page.entries, nextBefore: page.nextBefore }))
      .catch((e: Error) => {
        if (!controller.signal.aborted) setState({ status: "error", message: e.message });
      });
    return () => controller.abort();
  }, [address, attempt]);

  const loadMore = () => {
    if (state.status !== "ready" || !state.nextBefore || more.loading) return;
    setMore({ loading: true, error: null });
    fetchActivity(address, state.nextBefore)
      .then((page) => {
        setState((prev) =>
          prev.status === "ready"
            ? { status: "ready", entries: [...prev.entries, ...page.entries], nextBefore: page.nextBefore }
            : prev,
        );
        setMore({ loading: false, error: null });
      })
      .catch((e: Error) => setMore({ loading: false, error: e.message }));
  };

  if (state.status === "loading") return <Skeleton />;
  if (state.status === "error") {
    return (
      <Panel>
        <p role="alert">We could not load your activity. {state.message}</p>
        <button
          type="button"
          onClick={() => {
            setState({ status: "loading" });
            setAttempt((n) => n + 1);
          }}
          className="h-10 rounded-full bg-ink px-4 text-sm font-medium text-paper hover:bg-[#26251f]"
        >
          Try again
        </button>
      </Panel>
    );
  }
  if (state.entries.length === 0) {
    return (
      <Panel>
        <p>No activity yet. Your first latch will show here.</p>
      </Panel>
    );
  }

  const shown = state.entries.filter((entry) => matchesFilter(entry, filter));
  return (
    <>
      <div className="mt-6 flex gap-2" role="group" aria-label="Show">
        {FILTERS.map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setFilter(chip.id)}
            aria-pressed={filter === chip.id}
            className={`h-9 rounded-full px-4 text-sm ${filter === chip.id ? "bg-ink font-medium text-paper" : "bg-card text-ink-2 hover:bg-line"}`}
          >
            {chip.label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="mt-8 text-[15px] text-muted">
          {filter === "latches" ? "No latches" : "No unlatches"} in what is loaded so far.
        </p>
      ) : (
        groupByDay(shown).map((group) => (
          // A day label can repeat (an undated entry between dated ones), so key by the group's first entry.
          <section key={group.entries[0].signature} className="mt-6" aria-label={group.day}>
            {/* The day stays pinned while its rows scroll under it. */}
            <h2 className="sticky top-0 z-10 -mx-5 bg-paper/90 px-5 py-2 text-[13px] font-medium text-muted backdrop-blur-md">{group.day}</h2>
            <ul className="divide-y divide-line">
              {group.entries.map((entry) => (
                <Row key={entry.signature} entry={entry} />
              ))}
            </ul>
          </section>
        ))
      )}
      {state.nextBefore && (
        <div className="mt-6 flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={loadMore}
            disabled={more.loading}
            className="h-10 rounded-full bg-card px-5 text-sm font-medium hover:bg-line disabled:opacity-60"
          >
            {more.loading ? "Loading…" : "Load more"}
          </button>
          {more.error && (
            <p role="alert" className="text-sm text-amber-ink">
              {more.error}
            </p>
          )}
        </div>
      )}
    </>
  );
}

function Screen() {
  const wallet = useWallet();
  const { price, stale } = usePrice();
  const preview = usePreviewAddress();
  const address = wallet.address ?? preview;

  return (
    <>
      <TopBar priceMicroUsd={price} stale={stale} />
      <main className="mx-auto w-full max-w-[760px] flex-1 px-5 pt-8 pb-10 lg:pt-[52px]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="font-display text-[40px] leading-none font-medium tracking-[-0.04em] lg:text-[56px]">Activity</h1>
          {address && <Earned address={address} />}
        </div>
        {wallet.address && <ProtectedMoments />}
        {address ? (
          <ActivityList key={address} address={address} />
        ) : !wallet.ready ? (
          <Skeleton />
        ) : (
          <Panel>
            <p>Sign in to see your activity.</p>
            <button
              type="button"
              onClick={wallet.login}
              disabled={!wallet.configured}
              className="h-10 rounded-full bg-ink px-4 text-sm font-medium text-paper hover:bg-[#26251f] disabled:cursor-not-allowed disabled:bg-[#d5d4cc] disabled:text-muted"
            >
              Sign in
            </button>
          </Panel>
        )}
      </main>
      <BottomNav />
    </>
  );
}

export function ActivityScreen() {
  return (
    <WalletProvider>
      <Screen />
    </WalletProvider>
  );
}
