"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LatchCard } from "./latch-card";
import { LatchedView } from "./latched-view";
import { RegionNotice } from "./region-notice";
import { EventShield } from "./event-shield";
import { Replay } from "./replay";
import { Simulator } from "./simulator";
import { StakeCard } from "./stake-card";
import { ChartState } from "./state-panel";
import { AssetPicker, AssetPreview, useAssets } from "./asset-picker";
import { TopBar } from "./top-bar";
import { useSend } from "./use-send";
import { Welcome } from "./welcome";
import { WalletProvider, useWallet } from "./wallet";
import { api, type AccountSummary, type LatchPreview, type MarketSummary, type StakingSummary } from "@/lib/client/api";
import { change24hBps } from "@/lib/client/change";
import { buildUnlatch } from "@/lib/client/unlatch";
import { sol, usd } from "@/lib/client/format";

type Account = AccountSummary & { walletLamports: string };

const MARKET_REFRESH_MS = 15_000;
const HISTORY_REFRESH_MS = 60_000;
const ACCOUNT_REFRESH_MS = 30_000;
const SETTLE_READ_DELAY_MS = 4_000;

const CENT_MICRO_USD = 10_000n;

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

function LeftoverNotice({ account, onChanged }: { account: Account; onChanged: () => void }) {
  const wallet = useWallet();
  const send = useSend(onChanged);
  let text: string;
  if (account.status === "settling") {
    text = `Your last unlatch has one step left: ${usd(account.debtMicroUsd)} in fees to settle from your SOL, then the rest comes back to your wallet.`;
  } else if (account.status === "reserve") {
    text = account.autopilot
      ? `${sol(account.reserveLamports, 3)} SOL is ready in your Phoenix account for autopilot. Turn autopilot off first if you want it back in your wallet.`
      : `${sol(account.reserveLamports, 3)} SOL from your last unlatch is still in your Phoenix account, ready to come back to your wallet.`;
  } else if (account.status === "cash") {
    // Dust under a cent left after settling is not worth a banner that would read "$0.00".
    if (BigInt(account.usdcMicroUsd) < CENT_MICRO_USD) return null;
    text =`${usd(account.usdcMicroUsd)} from your last unlatch is still in your Phoenix account as dollars.`;
  } else {
    return null;
  }

  const bringBack = () => {
    const authority = wallet.address;
    if (!authority) return;
    void send.run((setLabel) => buildUnlatch(authority, wallet.signMessage, "There is nothing left to bring back.", setLabel));
  };

  return (
    <div role="status" className="tabular flex flex-wrap items-center gap-x-4 gap-y-2 bg-sky px-5 py-2.5 text-sm text-sky-ink lg:px-14">
      <span>{text}</span>
      {((account.status === "reserve" && !account.autopilot) || account.status === "settling") && wallet.canSign && send.state.status !== "done" && (
        <button
          type="button"
          onClick={bringBack}
          disabled={send.locked}
          className="shrink-0 rounded-full bg-sky-ink px-3.5 py-1.5 font-medium text-paper disabled:opacity-60"
        >
          {send.state.status === "working"
            ? send.state.label
            : account.status === "settling"
              ? "Finish and bring it back"
              : "Bring it back"}
        </button>
      )}
      {send.state.status === "done" && (
        <span>
          On its way back to your wallet.{" "}
          <a
            href={`https://solscan.io/tx/${send.state.signature}`}
            target="_blank"
            rel="noreferrer"
            className="font-medium underline underline-offset-2"
          >
            View on Solscan
          </a>
        </span>
      )}
      {send.state.status === "stopped" && <span className="text-amber-ink">{send.state.message}</span>}
    </div>
  );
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

const SIGN_IN_PROMPT_DELAY_MS = 4_000;
const SIGN_IN_PROMPTED_KEY = "latch:sign-in-prompted";

function alreadyPrompted(): boolean {
  try {
    return window.sessionStorage.getItem(SIGN_IN_PROMPTED_KEY) === "1";
  } catch {
    return false;
  }
}

function markPrompted() {
  try {
    window.sessionStorage.setItem(SIGN_IN_PROMPTED_KEY, "1");
  } catch {
    // Not saved; the visitor may see the prompt once more on their next visit this session.
  }
}

// A signed-out visitor gets Privy's sign-in window a few seconds after the app opens, once per browser
// session: closing it means no, so it does not come back until a new session.
function useSignInPrompt(wallet: ReturnType<typeof useWallet>) {
  const { configured, ready, address, login } = wallet;
  useEffect(() => {
    if (!configured || !ready || address || alreadyPrompted()) return;
    const timer = setTimeout(() => {
      markPrompted();
      login();
    }, SIGN_IN_PROMPT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [configured, ready, address, login]);
}

function Screen() {
  const wallet = useWallet();
  useSignInPrompt(wallet);
  const { market, prices, marketDown } = useMarketData();
  // True while a latch or unlatch done step is on screen.
  const [holding, setHolding] = useState(false);
  const { account, error, loading, refresh: refreshAccount } = useAccount(wallet.address, holding);
  const [stakeRound, setStakeRound] = useState(0);
  const staking = useStaking(wallet.address, stakeRound);
  const refresh = useCallback(() => {
    refreshAccount();
    setStakeRound((n) => n + 1);
  }, [refreshAccount]);
  const stakeCard = (
    <StakeCard summary={staking.summary} unavailable={staking.failed} priceMicroUsd={market?.markPriceMicroUsd ?? null} onChanged={refresh} />
  );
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
    setHolding(false);
    refresh();
    setTimeout(refresh, SETTLE_READ_DELAY_MS);
  }, [refresh]);

  const price = market?.markPriceMicroUsd ?? null;
  const latched = account?.status === "latched" ? account : null;
  const assets = useAssets();
  const [picked, setPicked] = useState("SOL");
  // Another asset is only previewed: SOL is the one Latch can latch today. Never while a done step is on
  // screen, so a latch confirmed after switching assets still shows its result.
  const previewing = holding ? null : (assets.find((asset) => asset.symbol === picked && asset.status !== "live") ?? null);

  return (
    <>
      <RegionNotice />
      <TopBar priceMicroUsd={price} change24hBps={change24hBps(prices, price)} stale={marketDown} />
      {(error || marketDown) && (
        <p role="alert" className="bg-amber px-5 py-2.5 text-sm text-amber-ink lg:px-14">
          {error ?? "Phoenix is not responding right now. Numbers may be out of date."}
        </p>
      )}
      {account && <LeftoverNotice account={account} onChanged={afterSend} />}
      {loading || (latched && !price) ? (
        <main className="flex-1 px-5 pt-8 lg:px-14 lg:pt-11">
          <ChartState kind="loading" className="h-[420px] lg:h-[560px]">
            Loading your account
          </ChartState>
        </main>
      ) : latched && price ? (
        <>
          <LatchedView
            summary={latched}
            pricesUsd={prices}
            priceMicroUsd={price}
            onUnlatched={afterSend}
            onHoldChange={setHolding}
          />
          <div className="px-5 pb-10 lg:px-14 lg:pb-11">
            <div className="border-t border-line pt-10 lg:pt-14">
              <EventShield latched />
            </div>
            <div className="mt-10 border-t border-line pt-10 lg:mt-14 lg:pt-14">
              <div className="max-w-[500px]">{stakeCard}</div>
            </div>
          </div>
        </>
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
            <Welcome active={account?.status === "new" || account?.status === "empty"} className="mt-8 lg:mt-10" />
          </div>
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
            {!holding && <AssetPicker assets={assets} selected={previewing?.symbol ?? "SOL"} onSelect={setPicked} />}
            {previewing && <AssetPreview asset={previewing} onBack={() => setPicked("SOL")} />}
            {/* Kept mounted while another asset is previewed, so a typed amount is not lost. */}
            <div hidden={Boolean(previewing)}>
              <LatchCard
                walletLamports={account ? BigInt(account.walletLamports) : null}
                priceMicroUsd={price}
                slippageBps={market?.slippageBps ?? null}
                onPreview={onPreview}
                onLatched={afterSend}
                onHoldChange={setHolding}
                staking={staking.summary}
                onStakeChanged={refresh}
              />
            </div>
            {!holding && <div className="mt-6">{stakeCard}</div>}
          </div>
          <div className="lg:col-start-1 lg:row-start-2">
            {prices.length > 1 && price && locked ? (
              <Simulator pricesUsd={prices} currentUsd={Number(price) / 1e6} amountSol={locked.sol} lockedValueUsd={locked.value} />
            ) : prices.length > 1 ? (
              <ChartState kind="empty" className="h-[260px] lg:h-[352px]">
                Enter an amount to see how your latch holds up.
              </ChartState>
            ) : (
              <ChartState kind="loading" className="h-[260px] lg:h-[352px]">
                Loading prices
              </ChartState>
            )}
          </div>
          <div className="mt-4 border-t border-line pt-10 lg:col-span-2 lg:row-start-3 lg:mt-6 lg:pt-14">
            <Replay />
          </div>
          <div className="mt-4 border-t border-line pt-10 lg:col-span-2 lg:row-start-4 lg:mt-6 lg:pt-14">
            <EventShield />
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
