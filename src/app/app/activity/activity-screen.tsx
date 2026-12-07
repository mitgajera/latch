"use client";

import { ProtectedMoments } from "@/components/protected-moments";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { AppMain } from "@/components/app-shell";
import { GLYPHS, Glyph as KitGlyph, PanelHead, Segmented, Title, TokenLogo, panel, btnInk, btnInkSmall, btnLine } from "@/components/kit";
import { useWallet } from "@/components/wallet";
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

const FILTER_OPTIONS: { value: ActivityFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "latches", label: "Latches" },
  { value: "unlatches", label: "Unlatches" },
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

function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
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
  latch: <KitGlyph>{GLYPHS.lock}</KitGlyph>,
  unlatch: <KitGlyph>{GLYPHS.open}</KitGlyph>,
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
  "autopilot-on": <KitGlyph>{GLYPHS.bolt}</KitGlyph>,
  "autopilot-off": <KitGlyph>{GLYPHS.bolt}</KitGlyph>,
  staked: <KitGlyph>{GLYPHS.stack}</KitGlyph>,
  unstaked: <KitGlyph>{GLYPHS.stack}</KitGlyph>,
  other: (
    <Glyph>
      <circle cx="6" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="18" cy="12" r="1" />
    </Glyph>
  ),
};

const KIND_TONE: Record<ActivityKind, string> = {
  latch: "bg-forest text-mint",
  unlatch: "bg-card text-ink-2",
  returned: "bg-card text-ink-2",
  setup: "bg-card text-ink-2",
  "autopilot-on": "bg-mint text-mint-ink",
  "autopilot-off": "bg-card text-ink-2",
  staked: "bg-mint text-mint-ink",
  unstaked: "bg-card text-ink-2",
  other: "bg-card text-ink-2",
};

function tokenText(entry: ActivityEntry): string | null {
  if (!entry.tokenAmount || entry.decimals === undefined || !entry.symbol) return null;
  const amount = Number(entry.tokenAmount) / 10 ** entry.decimals;
  const text = amount.toLocaleString(undefined, { maximumFractionDigits: amount >= 1 ? 3 : 6 });
  return `${entry.kind === "unstaked" ? "" : "+"}${text} ${entry.symbol}`;
}

function amountText(entry: ActivityEntry): string | null {
  if (entry.tokenAmount !== undefined) return tokenText(entry);
  if (entry.lamports === undefined) return null;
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
    <li className="group grid grid-cols-[auto_minmax(0,1fr)_auto_28px] items-center gap-3 border-t border-line py-[11px] first:border-t-0 first:pt-0.5">
      <span
        className={`flex size-9 flex-none items-center justify-center rounded-xl ${entry.ok ? KIND_TONE[entry.kind] : "bg-amber text-amber-ink"}`}
      >
        {KIND_ICON[entry.kind]}
      </span>
      <div className="min-w-0">
        <p className="truncate text-[14.5px] font-semibold">{labelOf(entry)}</p>
        <p className="tabular text-[12.5px] text-muted">
          {timeLabel(entry.time)}
          {!entry.ok && <span className="text-amber-ink">{entry.time === null ? "" : " · "}Did not go through</span>}
        </p>
      </div>
      <span className={`tabular text-right text-sm font-semibold whitespace-nowrap ${amount?.startsWith("+") ? "text-forest" : ""}`}>
        {amount}
      </span>
      <a
        href={`https://solscan.io/tx/${entry.signature}`}
        target="_blank"
        rel="noreferrer"
        aria-label={`${labelOf(entry)}${entry.time === null ? "" : ` at ${timeLabel(entry.time)}`}${amount ? `, ${amount}` : ""}: view on Solscan`}
        className="flex size-7 flex-none items-center justify-center rounded-[9px] text-muted transition-[opacity,background-color,color] duration-200 hover:bg-mint hover:text-mint-ink focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 [@media(hover:none)]:opacity-70"
      >
        <KitGlyph className="size-[15px]">{GLYPHS.out}</KitGlyph>
      </a>
    </li>
  );
}

function Skeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading your activity" className="rounded-[20px] bg-paper px-4 py-2 shadow-panel">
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
    <div className="flex flex-col items-center gap-4 rounded-[20px] bg-paper px-6 py-12 text-center text-[15px] text-muted shadow-panel">
      {children}
    </div>
  );
}

// What the wallet has earned on its current latch, or null when it is not latched. Kept with the
// address it was read for, so another wallet's earnings never show, even when that read fails.
function useEarned(address: string): string | null {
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
  return account?.status === "latched" ? account.unsettledFundingMicroUsd : null;
}

const monthName = new Intl.DateTimeFormat("en-US", { month: "long" });

// This month at a glance, counted from the rows loaded so far, then where to check every move.
function Side({ address, entries }: { address: string; entries: ActivityEntry[] | null }) {
  const earned = useEarned(address);
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime() / 1000;
  const month = entries?.filter((entry) => entry.ok && entry.time !== null && entry.time >= start) ?? null;
  const count = (kind: ActivityKind) => (month ? String(month.filter((entry) => entry.kind === kind).length) : "‒");
  const rows = [
    { label: "Latches", value: count("latch") },
    { label: "Unlatches", value: count("unlatch") },
    ...(earned ? [{ label: "Earned while latched", value: usd(earned, { sign: true }), tone: "text-forest" }] : []),
  ];
  return (
    <aside className="grid content-start gap-3.5">
      <section aria-labelledby="month-title" className={panel}>
        <PanelHead title={<span id="month-title">{monthName.format(now)} so far</span>}>
          <span className="text-[12.5px] text-muted">{now.getDate()} day{now.getDate() === 1 ? "" : "s"}</span>
        </PanelHead>
        <dl className="tabular mt-1 grid grid-cols-2 gap-x-3 gap-y-4">
          {rows.map((row) => (
            <div key={row.label} className="grid gap-[3px]">
              <dt className="text-[12px] text-muted">{row.label}</dt>
              <dd className={`font-display text-[22px] leading-[1.1] font-medium tracking-[-0.02em] ${"tone" in row ? row.tone : ""}`}>{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className={`${panel} grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1`}>
        <TokenLogo name="phoenix" size={28} />
        <p className="text-[13.5px]">
          <b className="block font-semibold">Every move is on chain.</b>
          <small className="block text-[12.5px] text-muted">Open any row to see it on Solscan.</small>
        </p>
        <a
          href={`https://solscan.io/account/${address}`}
          target="_blank"
          rel="noreferrer"
          className={`${btnLine} col-span-2 mt-2.5 justify-self-start`}
        >
          Your account
          <KitGlyph>{GLYPHS.out}</KitGlyph>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </section>
    </aside>
  );
}

// The side panels to the right of the feed on wide screens, staying in view while it scrolls; above it on phones.
function Columns({ side, children }: { side: ReactNode; children: ReactNode }) {
  return (
    <div className="mt-3.5 grid grid-cols-[minmax(0,1fr)] gap-3.5 text-[15px] leading-[1.45] lg:mt-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)] lg:items-start lg:gap-6">
      <div className="lg:sticky lg:top-[84px] lg:col-start-2 lg:row-start-1">{side}</div>
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">{children}</div>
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

  const side = <Side address={address} entries={state.status === "ready" ? state.entries : null} />;
  if (state.status === "loading") {
    return (
      <Columns side={side}>
        <Skeleton />
      </Columns>
    );
  }
  if (state.status === "error") {
    return (
      <Columns side={side}>
        <Panel>
          <p role="alert">We could not load your activity. {state.message}</p>
          <button
            type="button"
            onClick={() => {
              setState({ status: "loading" });
              setAttempt((n) => n + 1);
            }}
            className={btnInkSmall}
          >
            Try again
          </button>
        </Panel>
      </Columns>
    );
  }
  if (state.entries.length === 0) {
    return (
      <Columns side={side}>
        <Panel>
          <p>No activity yet. Your first latch will show here.</p>
        </Panel>
      </Columns>
    );
  }

  const shown = state.entries.filter((entry) => matchesFilter(entry, filter));
  return (
    <Columns side={side}>
      <Segmented
        label="Show"
        options={FILTER_OPTIONS}
        value={filter}
        onChange={setFilter}
        className="no-scrollbar mt-1 mb-0.5 max-w-full overflow-x-auto [&>button]:px-[11px] [&>button]:whitespace-nowrap"
      />
      {shown.length === 0 ? (
        <p className="mt-8 text-[15px] text-muted">
          {filter === "latches" ? "No latches" : "No unlatches"} in what is loaded so far.
        </p>
      ) : (
        groupByDay(shown).map((group) => (
          // A day label can repeat (an undated entry between dated ones), so key by the group's first entry.
          <section key={group.entries[0].signature} className="mt-1.5" aria-label={group.day}>
            {/* The day stays pinned under the top bar while its rows scroll under it. */}
            <h2 className="sticky top-[60px] z-10 -mx-4 bg-canvas/90 px-4 pt-2.5 pb-2 text-[13px] font-semibold text-ink-2 backdrop-blur-[10px] md:top-[68px] md:-mx-7 md:px-7">
              {group.day}
            </h2>
            <ul className="rounded-[20px] bg-paper px-4 py-0.5 shadow-panel">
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
            className={btnLine}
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
    </Columns>
  );
}

export function ActivityScreen() {
  const wallet = useWallet();
  const preview = usePreviewAddress();
  const address = wallet.address ?? preview;

  return (
    <AppMain>
      <div className="stagger">
        <Title lead="Every latch, every unlatch." className="mt-1.5 mb-3.5 md:mt-2 md:mb-[18px]">
          All of it on chain.
        </Title>
        {wallet.address && (
          <div className="[&>section]:mt-0">
            <ProtectedMoments />
          </div>
        )}
        {address ? (
          <ActivityList key={address} address={address} />
        ) : !wallet.ready ? (
          <div className="mt-3.5 lg:mt-5">
            <Skeleton />
          </div>
        ) : (
          <div className="mt-3.5 lg:mt-5">
            <Panel>
              <p>Sign in to see your activity.</p>
              <button
                type="button"
                onClick={wallet.login}
                disabled={!wallet.configured}
                className={btnInk}
              >
                Sign in
              </button>
            </Panel>
          </div>
        )}
      </div>
    </AppMain>
  );
}
