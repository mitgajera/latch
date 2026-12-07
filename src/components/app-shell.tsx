"use client";

import type { ReactNode } from "react";
import { AppDataProvider, useAppData } from "./app-data";
import { BottomNav } from "./bottom-nav";
import { RegionNotice } from "./region-notice";
import { TopBar } from "./top-bar";
import { WalletProvider } from "./wallet";

function Frame({ children }: { children: ReactNode }) {
  const { price, change24hBps, marketDown } = useAppData();
  return (
    <div className="flex min-h-full flex-1 flex-col bg-canvas">
      <RegionNotice />
      <TopBar priceMicroUsd={price} change24hBps={change24hBps} stale={marketDown} />
      {children}
      <BottomNav />
    </div>
  );
}

// Home, Protect, Earn, Activity and Profile share one wallet, one set of reads and one frame, so
// moving between tabs keeps the account and prices already loaded.
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <WalletProvider>
      <AppDataProvider>
        <Frame>{children}</Frame>
      </AppDataProvider>
    </WalletProvider>
  );
}

// The page column every tab sits in.
export function AppMain({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <main className={`mx-auto w-full max-w-[1180px] flex-1 px-4 pt-3.5 pb-[30px] min-[720px]:px-7 lg:pt-7 lg:pb-6 ${className}`}>{children}</main>
  );
}
