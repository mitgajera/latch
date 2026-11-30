"use client";

import type { ReactNode } from "react";
import { BottomNav } from "@/components/bottom-nav";
import { TopBar } from "@/components/top-bar";
import { WalletProvider } from "@/components/wallet";
import { MarketProvider, useMarketState } from "./live-market";

function Bar() {
  const state = useMarketState();
  return <TopBar priceMicroUsd={state.status === "ready" ? state.market.markPriceMicroUsd : null} />;
}

// The same shell as the app's own screens, so navigation stays put. Nothing here needs a sign-in.
export function LearnShell({ children }: { children: ReactNode }) {
  return (
    <WalletProvider>
      <MarketProvider>
        <Bar />
        {children}
        <BottomNav />
      </MarketProvider>
    </WalletProvider>
  );
}
