"use client";

import { useSyncExternalStore } from "react";
import { useAppData } from "@/components/app-data";
import { AppMain } from "@/components/app-shell";
import { Title, btnInk, btnLine } from "@/components/kit";
import { ExportSection, SignInSection } from "@/components/profile/account-sections";
import { FundsCard } from "@/components/profile/funds-card";
import { AutopilotStats } from "@/components/profile/autopilot-stats";
import { HistorySection } from "@/components/profile/history-section";
import { PermissionsCard } from "@/components/profile/permissions-card";
import { PhoenixSection } from "@/components/profile/phoenix-section";
import { SecuritySection, SendSection } from "@/components/profile/security-sections";
import { HelpSection, PreferencesSection } from "@/components/profile/settings-sections";
import { Shimmer } from "@/components/profile/ui";
import { useAccount, useHistory } from "@/components/profile/use-profile-data";
import { WalletSection } from "@/components/profile/wallet-section";
import { useWallet } from "@/components/wallet";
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
    <div role="status" aria-busy="true" aria-label="Loading your profile" className="rounded-[20px] bg-paper p-5 shadow-panel sm:p-7">
      <Shimmer className="h-3.5 w-28 bg-line" />
      <Shimmer className="mt-3 h-10 w-48 bg-line" />
      <Shimmer className="mt-10 h-3.5 w-16 bg-line" />
      <Shimmer className="mt-3 h-4 w-full max-w-[420px] bg-line" />
    </div>
  );
}

function Profile({ address, signedIn, price }: { address: string; signedIn: boolean; price: string | null }) {
  const wallet = useWallet();
  const { staking, refresh } = useAppData();
  const [account, retryAccount] = useAccount(address);
  const [history, retryHistory] = useHistory(address);
  const [unit, setUnit] = usePreferredUnit();

  // As in the design: wallet and security first, then what autopilot may do, Send and what autopilot did; the rest below.
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 text-[15px] leading-[1.45] md:grid-cols-2">
      <WalletSection address={address} account={account} price={price} unit={unit} onRetry={retryAccount} />
      <SecuritySection />
      <PermissionsCard />
      {signedIn && <SendSection account={account} onSent={retryAccount} />}
      {/* Beside what autopilot may do; full width below it when Send takes that place. */}
      {signedIn && (
        <div className={`grid min-w-0 ${wallet.embedded ? "md:col-span-2" : ""}`}>
          <AutopilotStats history={history} />
        </div>
      )}
      {account.status === "ready" && (
        <FundsCard
          account={account.value}
          staking={signedIn && wallet.address === address ? staking.summary : null}
          priceMicroUsd={price}
          canAct={signedIn}
          onChanged={() => {
            retryAccount();
            refresh();
          }}
        />
      )}
      <PhoenixSection address={address} account={account} />
      <HistorySection history={history} account={account} onRetry={retryHistory} />
      {signedIn && <SignInSection address={address} />}
      {signedIn && <ExportSection address={address} />}
      <PreferencesSection unit={unit} onUnit={setUnit} />
      <HelpSection />
      {signedIn && (
        <div className="border-t border-line pt-8 md:col-span-2">
          <button
            type="button"
            onClick={() => void wallet.logout()}
            className={`${btnLine} w-full text-amber-ink sm:w-auto`}
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function ProfileScreen() {
  const wallet = useWallet();
  const { price } = useAppData();
  const preview = usePreviewAddress();
  const address = wallet.address ?? preview;
  // Privy's own sections need a real sign-in; a development preview shows only public data.
  const signedIn = wallet.configured && wallet.address !== null;

  return (
    <AppMain>
      <Title lead="Your keys, your account." className="mt-1.5 mb-3.5 md:mt-2 md:mb-[18px]">
        Latch only holds the switch.
      </Title>
      {address ? (
        <Profile key={address} address={address} signedIn={signedIn} price={price} />
      ) : !wallet.ready ? (
        <Loading />
      ) : (
        <div className="flex flex-col items-center gap-4 rounded-[20px] bg-paper px-6 py-12 text-center shadow-panel">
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
            className={btnInk}
          >
            Sign in
          </button>
        </div>
      )}
    </AppMain>
  );
}
