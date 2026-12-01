"use client";

import { usePrivy, type User } from "@privy-io/react-auth";
import { useExportWallet } from "@privy-io/react-auth/solana";
import { useState } from "react";
import { EMBEDDED_CLIENTS, shortAddress } from "@/components/wallet";
import { icons, Pill, Row, Section, Group } from "./ui";

type LinkedWallet = Extract<User["linkedAccounts"][number], { type: "wallet" }>;

function isEmbedded(wallet: LinkedWallet): boolean {
  return EMBEDDED_CLIENTS.has(wallet.walletClientType ?? "");
}

const WALLET_NAMES: Record<string, string> = {
  phantom: "Phantom",
  solflare: "Solflare",
  backpack: "Backpack",
};

function walletName(wallet: LinkedWallet): string {
  if (isEmbedded(wallet)) return "Latch wallet";
  const client = wallet.walletClientType ?? "";
  return WALLET_NAMES[client] ?? (client ? client.charAt(0).toUpperCase() + client.slice(1) : "Wallet");
}

function solanaWallets(user: User | null): LinkedWallet[] {
  return (user?.linkedAccounts ?? []).filter(
    (account): account is LinkedWallet => account.type === "wallet" && account.chainType === "solana",
  );
}

const smallButton = "h-9 rounded-full bg-card px-3.5 text-sm font-medium text-ink hover:bg-line";

// Privy hooks: mount only inside a configured, signed-in WalletProvider.
export function SignInSection({ address }: { address: string }) {
  const { user, linkEmail, linkWallet } = usePrivy();
  const email = user?.linkedAccounts.find((account) => account.type === "email");
  const wallets = solanaWallets(user);
  const hasExternal = wallets.some((wallet) => !isEmbedded(wallet));
  // Signed in with email, Latch holds the wallet; linking a wallet app as well would only blur which one is in use.
  const usingLatchWallet = wallets.some((wallet) => wallet.address === address && isEmbedded(wallet));

  return (
    <Section title="Sign-in methods" description="Any of these signs you in to the same Latch wallet.">
      <Group>
        {email ? (
          <Row icon={icons.mail} label="Email" detail={<span className="break-all">{email.address}</span>} />
        ) : (
          <Row
            icon={icons.mail}
            label="Email"
            detail="Add one so you can always sign in to see your latch, even on a device without your wallet app. Your wallet app still approves every transaction."
          >
            <button type="button" onClick={linkEmail} className={smallButton}>
              Link email
            </button>
          </Row>
        )}
        {wallets.map((wallet) => (
          <Row
            key={wallet.address}
            icon={icons.wallet}
            label={walletName(wallet)}
            detail={<span className="tabular">{shortAddress(wallet.address)}</span>}
          >
            {wallet.address === address && <Pill tone="plain">In use</Pill>}
          </Row>
        ))}
        {!hasExternal && !usingLatchWallet && (
          <Row icon={icons.wallet} label="Wallet app" detail="Phantom, Solflare or Backpack">
            <button type="button" onClick={() => linkWallet({ walletChainType: "solana-only" })} className={smallButton}>
              Link a wallet
            </button>
          </Row>
        )}
      </Group>
    </Section>
  );
}

export function ExportSection({ address }: { address: string }) {
  const { user } = usePrivy();
  const embedded = solanaWallets(user).find((wallet) => wallet.address === address && isEmbedded(wallet));
  if (!embedded) return null;
  return <ExportRow address={address} />;
}

function ExportRow({ address }: { address: string }) {
  const { exportWallet } = useExportWallet();
  const [state, setState] = useState<"idle" | "open" | "error">("idle");
  const open = () => {
    setState("open");
    // Privy shows the key in its own secure window; Latch never sees it.
    exportWallet({ address }).then(
      () => setState("idle"),
      () => setState("error"),
    );
  };
  return (
    <Section
      title="Export wallet"
      description="This wallet is yours. Export its key to use it in Phantom or another wallet."
    >
      <Group>
        <Row
          icon={icons.key}
          label="Export key"
          detail={
            state === "error" ? (
              <span role="alert" className="text-amber-ink">
                Export did not open. Please try again.
              </span>
            ) : (
              "Opens a secure Privy window. Keep the key private: anyone with it controls this wallet."
            )
          }
        >
          <button type="button" onClick={open} disabled={state === "open"} className={`${smallButton} disabled:opacity-60`}>
            {state === "open" ? "Opening…" : "Export"}
          </button>
        </Row>
      </Group>
    </Section>
  );
}
