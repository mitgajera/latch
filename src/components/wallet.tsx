"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { PrivyProvider, usePrivy, type User } from "@privy-io/react-auth";
import {
  defaultSolanaRpcsPlugin,
  toSolanaWalletConnectors,
  useSignAndSendTransaction,
  useSignTransaction,
  useWallets,
} from "@privy-io/react-auth/solana";
import { getBase58Decoder, getBase64Decoder, getBase64Encoder } from "@solana/kit";

interface WalletState {
  ready: boolean;
  configured: boolean;
  address: string | null;
  canSign: boolean;
  login: () => void;
  logout: () => Promise<void>;
  // Reconnects the linked wallet when it is known but not connected in this browser.
  reconnect: () => void;
  // Signs and sends a base64 wire transaction, waits for confirmation, returns the signature.
  signAndSend: (base64Transaction: string) => Promise<string>;
  // Signs without sending, for transactions another party co-signs and broadcasts. Returns base64.
  signOnly: (base64Transaction: string) => Promise<string>;
}

const WalletContext = createContext<WalletState | null>(null);

const APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID;

const unconfigured: WalletState = {
  ready: true,
  configured: false,
  address: null,
  canSign: false,
  login: () => {},
  logout: async () => {},
  reconnect: () => {},
  signAndSend: () => Promise.reject(new Error("Wallet sign-in is not configured.")),
  signOnly: () => Promise.reject(new Error("Wallet sign-in is not configured.")),
};

function linkedSolanaAddress(user: User | null): string | null {
  if (!user) return null;
  const linked = user.linkedAccounts.flatMap((account) =>
    account.type === "wallet" && account.chainType === "solana" ? [account.address] : [],
  );
  if (user.wallet?.chainType === "solana" && linked.includes(user.wallet.address)) return user.wallet.address;
  return linked[0] ?? null;
}

function PrivyWallet({ children }: { children: ReactNode }) {
  const { ready, authenticated, user, login, logout, connectWallet } = usePrivy();
  const { ready: walletsReady, wallets } = useWallets();
  const { signAndSendTransaction } = useSignAndSendTransaction();
  const { signTransaction } = useSignTransaction();

  // Only a wallet linked to this Privy user may act; another connected wallet is never a fallback.
  const address = authenticated ? linkedSolanaAddress(user) : null;
  const wallet = address ? (wallets.find((w) => w.address === address) ?? null) : null;

  const signAndSend = useCallback(
    async (base64Transaction: string) => {
      if (!wallet) throw new Error("Sign in to continue.");
      const { signature } = await signAndSendTransaction({
        transaction: new Uint8Array(getBase64Encoder().encode(base64Transaction)),
        wallet,
        chain: "solana:mainnet",
      });
      return getBase58Decoder().decode(signature);
    },
    [wallet, signAndSendTransaction],
  );

  const signOnly = useCallback(
    async (base64Transaction: string) => {
      if (!wallet) throw new Error("Sign in to continue.");
      const { signedTransaction } = await signTransaction({
        transaction: new Uint8Array(getBase64Encoder().encode(base64Transaction)),
        wallet,
        chain: "solana:mainnet",
      });
      return getBase64Decoder().decode(signedTransaction);
    },
    [wallet, signTransaction],
  );

  const value = useMemo<WalletState>(
    () => ({
      ready: ready && (!authenticated || walletsReady),
      configured: true,
      address,
      canSign: Boolean(wallet),
      login,
      logout,
      reconnect: () => connectWallet({ walletChainType: "solana-only" }),
      signAndSend,
      signOnly,
    }),
    [ready, authenticated, walletsReady, address, wallet, login, logout, connectWallet, signAndSend, signOnly],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  if (!APP_ID) return <WalletContext.Provider value={unconfigured}>{children}</WalletContext.Provider>;
  return (
    <PrivyProvider
      appId={APP_ID}
      config={{
        loginMethods: ["email", "wallet"],
        appearance: {
          theme: "light",
          accentColor: "#0f3d30",
          walletChainType: "solana-only",
          landingHeader: "Sign in to Latch",
          walletList: ["phantom", "solflare", "backpack", "detected_solana_wallets"],
        },
        embeddedWallets: { solana: { createOnLogin: "users-without-wallets" }, ethereum: { createOnLogin: "off" } },
        externalWallets: { solana: { connectors: toSolanaWalletConnectors() } },
        plugins: [defaultSolanaRpcsPlugin()],
      }}
    >
      <PrivyWallet>{children}</PrivyWallet>
    </PrivyProvider>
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
