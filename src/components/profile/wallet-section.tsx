"use client";

import { hasPrice, lamportsToUsd, sol, usd } from "@/lib/client/format";
import type { AmountUnit } from "@/lib/client/preferences";
import { CopyButton, Glyph, icons, Section, Shimmer } from "./ui";
import type { Account, Loadable } from "./use-profile-data";

function Balance({ lamports, price, unit }: { lamports: string; price: string | null; unit: AmountUnit }) {
  const solText = `${sol(lamports, 4)} SOL`;
  const usdText = hasPrice(price) ? usd(lamportsToUsd(BigInt(lamports), BigInt(price))) : null;
  const [main, aside] = unit === "usd" && usdText ? [usdText, solText] : [solText, usdText];
  return (
    <>
      <p className="tabular font-display text-[40px] leading-none font-medium tracking-[-0.03em] lg:text-[48px]">{main}</p>
      <p className="tabular mt-2 text-[15px] text-muted">{aside ?? "Dollar value loading…"}</p>
    </>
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
    <Section title="Your wallet">
      <div className="rounded-[24px] bg-card p-5 sm:p-7">
        <p className="text-[13px] font-medium text-muted">SOL in this wallet</p>
        <div className="mt-2 min-h-[72px] lg:min-h-[80px]">
          {account.status === "ready" ? (
            <Balance lamports={account.value.walletLamports} price={price} unit={unit} />
          ) : account.status === "loading" ? (
            <div role="status" aria-label="Loading your balance">
              <Shimmer className="h-10 w-48 bg-line lg:h-12" />
              <Shimmer className="mt-3 h-4 w-24 bg-line" />
            </div>
          ) : (
            <p role="alert" className="pt-2 text-[15px] text-amber-ink">
              We could not read your balance.{" "}
              <button type="button" onClick={onRetry} className="font-medium underline underline-offset-2">
                Try again
              </button>
            </p>
          )}
        </div>

        <div className="mt-6 border-t border-line pt-5">
          <p className="text-[13px] font-medium text-muted">Address</p>
          <p className="tabular mt-1.5 text-[15px] leading-relaxed break-all text-ink sm:text-base">{address}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <CopyButton text={address}>Copy address</CopyButton>
            <a
              href={`https://solscan.io/account/${address}`}
              target="_blank"
              rel="noreferrer"
              className="flex h-10 items-center gap-2 rounded-full bg-paper px-4 text-sm font-medium text-ink shadow-[0_0_0_1px_var(--color-line)] hover:bg-line"
            >
              <Glyph className="size-4">{icons.external}</Glyph>
              View on Solscan
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </div>
          <p className="mt-4 max-w-[52ch] text-[13px] text-muted">
            To add SOL, send it to this address from any Solana wallet or exchange.
          </p>
        </div>
      </div>
    </Section>
  );
}
