"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { isAddress } from "@solana/kit";

interface WalletState {
  address: string | null;
  canSign: boolean;
  connect: (address: string) => boolean;
  disconnect: () => void;
}

const WalletContext = createContext<WalletState | null>(null);

// Read-only stand-in until Privy is configured: it can view an address but never sign.
export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const connect = (candidate: string) => {
    const trimmed = candidate.trim();
    if (!isAddress(trimmed)) return false;
    setAddress(trimmed);
    return true;
  };
  return (
    <WalletContext.Provider value={{ address, canSign: false, connect, disconnect: () => setAddress(null) }}>
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet(): WalletState {
  const state = useContext(WalletContext);
  if (!state) throw new Error("useWallet must be used inside WalletProvider");
  return state;
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}
