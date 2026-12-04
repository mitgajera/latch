"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { PrivyProvider, useMfaEnrollment, usePrivy, useSigners, type User } from "@privy-io/react-auth";
import {
  defaultSolanaRpcsPlugin,
  toSolanaWalletConnectors,
  useSignAndSendTransaction,
  useSignMessage,
  useSignTransaction,
  useWallets,
} from "@privy-io/react-auth/solana";
import { getBase58Decoder, getBase64Decoder, getBase64Encoder } from "@solana/kit";
import { waitForConfirmation } from "@/lib/client/confirm";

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
  // On a Latch wallet, Latch's own review screen is the confirmation, so Privy's window is skipped
  // unless `walletPrompt` asks for it (sending SOL to someone else). A wallet app always asks.
  signAndSend: (base64Transaction: string, options?: SignOptions) => Promise<string>;
  // Signs without sending, for transactions another party co-signs and broadcasts. Returns base64.
  signOnly: (base64Transaction: string, options?: SignOptions) => Promise<string>;
  // Signs a plain text message (no transaction). Returns the signature in base58.
  signMessage: (text: string) => Promise<string>;
  // True for a wallet Latch holds for the user through Privy (email sign-in), not a wallet app.
  embedded: boolean;
  // Whether an authenticator app guards this account. Once on, Privy asks for its code before signing.
  authenticatorOn: boolean;
  // Opens Privy's own window to scan a QR code into an authenticator app. Rejects if it fails or closes.
  setUpAuthenticator: () => Promise<void>;
  removeAuthenticator: () => Promise<void>;
  // A fresh Privy access token for Latch's own API calls that must prove who is asking. Null when signed out.
  accessToken: () => Promise<string | null>;
  // Lets Latch's server sign for this Latch wallet, limited by the given policy (Event Shield).
  addShieldSigner: (signerId: string, policyId: string) => Promise<void>;
  // Removes every server signer from this Latch wallet.
  removeShieldSigners: () => Promise<void>;
}

export interface SignOptions {
  walletPrompt?: boolean;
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
  signMessage: () => Promise.reject(new Error("Wallet sign-in is not configured.")),
  embedded: false,
  authenticatorOn: false,
  setUpAuthenticator: () => Promise.reject(new Error("Wallet sign-in is not configured.")),
  removeAuthenticator: () => Promise.reject(new Error("Wallet sign-in is not configured.")),
  accessToken: () => Promise.resolve(null),
  addShieldSigner: () => Promise.reject(new Error("Wallet sign-in is not configured.")),
  removeShieldSigners: () => Promise.reject(new Error("Wallet sign-in is not configured.")),
};

// Privy's names for the wallets it holds for a user. The one list both the label and the gating use.
export const EMBEDDED_CLIENTS: ReadonlySet<string> = new Set(["privy", "privy-v2"]);

function isEmbeddedAddress(user: User | null, address: string | null): boolean {
  if (!user || !address) return false;
  return user.linkedAccounts.some(
    (account) =>
      account.type === "wallet" && account.chainType === "solana" && account.address === address && EMBEDDED_CLIENTS.has(account.walletClientType ?? ""),
  );
}

function linkedSolanaAddress(user: User | null): string | null {
  if (!user) return null;
  const linked = user.linkedAccounts.flatMap((account) =>
    account.type === "wallet" && account.chainType === "solana" ? [account.address] : [],
  );
  if (user.wallet?.chainType === "solana" && linked.includes(user.wallet.address)) return user.wallet.address;
  return linked[0] ?? null;
}

function PrivyWallet({ children }: { children: ReactNode }) {
  const { ready, authenticated, user, login, logout, connectWallet, getAccessToken } = usePrivy();
  const { addSigners, removeSigners } = useSigners();
  const { ready: walletsReady, wallets } = useWallets();
  const { signAndSendTransaction } = useSignAndSendTransaction();
  const { signTransaction } = useSignTransaction();
  const { signMessage: signSolanaMessage } = useSignMessage();
  const { showMfaEnrollmentModal, unenrollWithTotp } = useMfaEnrollment();

  // Only a wallet linked to this Privy user may act; another connected wallet is never a fallback.
  const address = authenticated ? linkedSolanaAddress(user) : null;
  const wallet = address ? (wallets.find((w) => w.address === address) ?? null) : null;
  const embedded = isEmbeddedAddress(user, address);
  // Any enrolled method counts: Privy enforces whichever one is set, so Latch must not show it as off.
  const authenticatorOn = (user?.mfaMethods.length ?? 0) > 0;

  const signAndSend = useCallback(
    async (base64Transaction: string, options?: SignOptions) => {
      if (!wallet) throw new Error("Sign in to continue.");
      const { signature } = await signAndSendTransaction({
        transaction: new Uint8Array(getBase64Encoder().encode(base64Transaction)),
        wallet,
        chain: "solana:mainnet",
        // Sent without the wallet's own confirmation wait, which uses Solana's public endpoint and
        // often times out after the transaction is in; Latch confirms through its own instead.
        options: { uiOptions: { showWalletUIs: options?.walletPrompt ?? false }, optimisticBroadcast: true },
      });
      const sent = getBase58Decoder().decode(signature);
      await waitForConfirmation(sent);
      return sent;
    },
    [wallet, signAndSendTransaction],
  );

  const signOnly = useCallback(
    async (base64Transaction: string, options?: SignOptions) => {
      if (!wallet) throw new Error("Sign in to continue.");
      const { signedTransaction } = await signTransaction({
        transaction: new Uint8Array(getBase64Encoder().encode(base64Transaction)),
        wallet,
        chain: "solana:mainnet",
        options: { uiOptions: { showWalletUIs: options?.walletPrompt ?? false } },
      });
      return getBase64Decoder().decode(signedTransaction);
    },
    [wallet, signTransaction],
  );

  const signMessage = useCallback(
    async (text: string) => {
      if (!wallet) throw new Error("Sign in to continue.");
      const { signature } = await signSolanaMessage({
        message: new TextEncoder().encode(text),
        wallet,
        options: { uiOptions: { showWalletUIs: false } },
      });
      return getBase58Decoder().decode(signature);
    },
    [wallet, signSolanaMessage],
  );

  const addShieldSigner = useCallback(
    async (signerId: string, policyId: string) => {
      if (!address || !embedded) throw new Error("Event Shield runs on Latch wallets.");
      await addSigners({ address, signers: [{ signerId, policyIds: [policyId] }] });
    },
    [address, embedded, addSigners],
  );

  const removeShieldSigners = useCallback(async () => {
    if (!address || !embedded) return;
    await removeSigners({ address });
  }, [address, embedded, removeSigners]);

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
      signMessage,
      embedded,
      authenticatorOn,
      setUpAuthenticator: showMfaEnrollmentModal,
      removeAuthenticator: unenrollWithTotp,
      accessToken: getAccessToken,
      addShieldSigner,
      removeShieldSigners,
    }),
    [
      ready,
      authenticated,
      walletsReady,
      address,
      wallet,
      login,
      logout,
      connectWallet,
      signAndSend,
      signOnly,
      signMessage,
      embedded,
      authenticatorOn,
      showMfaEnrollmentModal,
      unenrollWithTotp,
      getAccessToken,
      addShieldSigner,
      removeShieldSigners,
    ],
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
