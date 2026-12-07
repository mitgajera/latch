"use client";

import { hasPrice, lamportsToUsd, sol, usd } from "@/lib/client/format";
import type { AmountUnit } from "@/lib/client/preferences";
import { TokenLogo } from "../kit";
import { WalletAvatar } from "../wallet-avatar";
import { CopyIconButton, profilePanel, Shimmer, SolscanLink } from "./ui";
import type { Account, Loadable } from "./use-profile-data";

const short = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;

function amount(lamports: bigint, price: string | null, unit: AmountUnit) {
  const solText = `${sol(lamports.toString(), 4)} SOL`;
  return unit === "usd" && hasPrice(price) ? usd(lamportsToUsd(lamports, BigInt(price))) : solText;
}

// What sits in the user's Phoenix account, in the unit it is held in there.
function inPhoenix(account: Account, price: string | null, unit: AmountUnit): string {
  switch (account.status) {
    case "latched":
      return amount(BigInt(account.collateralLamports), price, unit);
    case "reserve":
      return amount(BigInt(account.reserveLamports), price, unit);
    case "cash":
      return usd(BigInt(account.usdcMicroUsd));
    default:
      return amount(0n, price, unit);
  }
}

function Line({ logo, label, value }: { logo: "sol" | "phoenix"; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line py-2.5 text-[14px]">
      <dt className="flex items-center gap-[7px] text-muted">
        <TokenLogo name={logo} size={20} />
        {label}
      </dt>
      <dd className="tabular font-semibold">{value}</dd>
    </div>
  );
}

export function WalletSection({
  address,
  account,
  price,
  unit,
  onRetry,
}: {
  address: string;
  account: Loadable<Account>;
  price: string | null;
  unit: AmountUnit;
  onRetry: () => void;
}) {
  return (
    <section aria-label="Your wallet" className={profilePanel}>
      <div className="flex items-center gap-3 pb-[11px]">
        <WalletAvatar address={address} className="size-9" />
        <div className="min-w-0 flex-1">
          <p className="tabular truncate text-[14.5px] font-semibold" title={address}>
            {short(address)}
          </p>
          <p className="text-[12.5px] text-muted">Solana mainnet</p>
        </div>
        <CopyIconButton text={address} label="Copy address" />
        <SolscanLink path={`account/${address}`} label="View your wallet on Solscan" />
      </div>
      <div className="mt-1.5">
        {account.status === "ready" ? (
          <dl>
            <Line logo="sol" label="In wallet" value={amount(BigInt(account.value.walletLamports), price, unit)} />
            <Line logo="phoenix" label="In your Phoenix account" value={inPhoenix(account.value, price, unit)} />
          </dl>
        ) : account.status === "loading" ? (
          <div role="status" aria-label="Loading your balance" className="space-y-4 py-3">
            <Shimmer className="h-4 w-full bg-line" />
            <Shimmer className="h-4 w-full bg-line" />
          </div>
        ) : (
          <p role="alert" className="py-3 text-[14px] text-amber-ink">
            We could not read your balance.{" "}
            <button type="button" onClick={onRetry} className="font-medium underline underline-offset-2">
              Try again
            </button>
          </p>
        )}
      </div>
      {account.status === "ready" && BigInt(account.value.walletLamports) === 0n && (
        <p className="mt-1 text-[12.5px] text-muted">To add SOL, send it to this address from any Solana wallet or exchange.</p>
      )}
    </section>
  );
}
