"use client";

import { useSyncExternalStore } from "react";
import { BottomNav } from "@/components/bottom-nav";
import { ExportSection, SignInSection } from "@/components/profile/account-sections";
import { HistorySection } from "@/components/profile/history-section";
import { PhoenixSection } from "@/components/profile/phoenix-section";
import { SecuritySection, SendSection } from "@/components/profile/security-sections";
import { HelpSection, PreferencesSection } from "@/components/profile/settings-sections";
import { Shimmer } from "@/components/profile/ui";
import { useAccount, useHistory, usePrice } from "@/components/profile/use-profile-data";
import { WalletSection } from "@/components/profile/wallet-section";
import { TopBar } from "@/components/top-bar";
import { WalletProvider, useWallet } from "@/components/wallet";
import { usePreferredUnit } from "@/lib/client/preferences";

// In development only, `?as=<address>` previews any wallet's public data without signing in.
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

function Loading() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading your profile" className="rounded-[24px] bg-card p-5 sm:p-7">
      <Shimmer className="h-3.5 w-28 bg-line" />
      <Shimmer className="mt-3 h-10 w-48 bg-line" />
      <Shimmer className="mt-10 h-3.5 w-16 bg-line" />
      <Shimmer className="mt-3 h-4 w-full max-w-[420px] bg-line" />
    </div>
  );
}

function Profile({ address, signedIn, price }: { address: string; signedIn: boolean; price: string | null }) {
  const wallet = useWallet();
  const [account, retryAccount] = useAccount(address);
  const [history, retryHistory] = useHistory(address);
  const [unit, setUnit] = usePreferredUnit();

  // Its own wrapper, so the first section sits right under the heading.
  return (
    <div>
      <WalletSection address={address} account={account} price={price} unit={unit} onRetry={retryAccount} />
      {signedIn && <SendSection account={account} onSent={retryAccount} />}
      {signedIn && <SecuritySection />}
      {signedIn && <SignInSection address={address} />}
      {signedIn && <ExportSection address={address} />}
      <PhoenixSection address={address} account={account} />
      <HistorySection history={history} account={account} onRetry={retryHistory} />
      <PreferencesSection unit={unit} onUnit={setUnit} />
      <HelpSection />
      {signedIn && (
        <div className="mt-12 border-t border-line pt-8">
          <button
            type="button"
            onClick={() => void wallet.logout()}
            className="h-11 w-full rounded-full bg-card px-5 text-[15px] font-medium text-ink hover:bg-line sm:w-auto"
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function Screen() {
  const wallet = useWallet();
  const price = usePrice();
  const preview = usePreviewAddress();
  const address = wallet.address ?? preview;
  // Privy's own sections need a real sign-in; a development preview shows only public data.
  const signedIn = wallet.configured && wallet.address !== null;

  return (
    <>
      <TopBar priceMicroUsd={price} />
      <main className="mx-auto w-full max-w-[760px] flex-1 px-5 pt-8 pb-16 lg:pt-[52px]">
        <h1 className="mb-8 font-display text-[40px] leading-none font-medium tracking-[-0.04em] lg:mb-10 lg:text-[56px]">
          Profile
        </h1>
        {address ? (
          <Profile key={address} address={address} signedIn={signedIn} price={price} />
        ) : !wallet.ready ? (
          <Loading />
        ) : (
          <div className="flex flex-col items-center gap-4 rounded-[24px] bg-card px-6 py-12 text-center">
            <div>
              <p className="text-[17px] font-medium">Sign in to see your profile</p>
              <p className="mt-1 text-[15px] text-muted">
                {wallet.configured
                  ? "Your wallet, your Phoenix account and your settings live here."
                  : "Sign-in is not set up on this site yet."}
              </p>
            </div>
            <button
              type="button"
              onClick={wallet.login}
              disabled={!wallet.configured}
              className="h-10 rounded-full bg-ink px-4 text-sm font-medium text-paper hover:bg-[#26251f] disabled:cursor-not-allowed disabled:bg-[#d5d4cc] disabled:text-muted"
            >
              Sign in
            </button>
          </div>
        )}
      </main>
      <BottomNav />
    </>
  );
}

export function ProfileScreen() {
  return (
    <WalletProvider>
      <Screen />
    </WalletProvider>
  );
}
