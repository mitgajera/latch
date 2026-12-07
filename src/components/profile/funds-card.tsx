"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { BringBack } from "../bring-back";
import { GLYPHS, Glyph, TokenLogo, panel, type LogoName } from "../kit";
import type { Account } from "./use-profile-data";
import type { StakingSummary } from "@/lib/client/api";
import { hasPrice, lamportsToUsd, sol, usd } from "@/lib/client/format";

interface Line {
  key: string;
  logo: LogoName;
  label: string;
  detail: ReactNode;
  lamports: bigint;
  microUsd: bigint | null;
  shown: ReactNode;
  action?: ReactNode;
}

function solText(lamports: bigint): string {
  return `${sol(lamports, lamports > 0n && lamports < 10_000_000n ? 4 : 3)} SOL`;
}

function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-0.5 font-semibold text-forest">
      {children}
      <Glyph className="size-[15px] transition-transform duration-250 group-hover:translate-x-0.5">{GLYPHS.chev}</Glyph>
    </Link>
  );
}

// Where every bit of the user's SOL sits right now: their wallet, staked, and each state their own
// Phoenix account can be in. Rows with nothing in them are left out.
export function FundsCard({
  account,
  staking,
  priceMicroUsd,
  canAct,
  onChanged,
}: {
  account: Account;
  staking: StakingSummary | null;
  priceMicroUsd: string | null;
  canAct: boolean;
  onChanged: () => void;
}) {
  const price = hasPrice(priceMicroUsd) ? BigInt(priceMicroUsd) : null;
  const worth = (lamports: bigint) => (price === null ? null : lamportsToUsd(lamports, price));
  const lines: Line[] = [];

  const wallet = BigInt(account.walletLamports);
  if (wallet > 0n) {
    lines.push({ key: "wallet", logo: "sol", label: "In your wallet", detail: "Yours to send or latch", lamports: wallet, microUsd: worth(wallet), shown: solText(wallet) });
  }

  for (const token of staking?.tokens ?? []) {
    const atoms = BigInt(token.atoms);
    if (atoms === 0n) continue;
    const value = token.valueLamports === null ? null : BigInt(token.valueLamports);
    lines.push({
      key: `staked-${token.id}`,
      logo: token.id,
      label: `Staked as ${token.symbol}`,
      detail: value === null ? `${sol(atoms, 4)} ${token.symbol}, value not available right now` : `${sol(atoms, 4)} ${token.symbol}, worth ${solText(value)}`,
      lamports: value ?? 0n,
      microUsd: value === null ? null : worth(value),
      shown: value === null ? `${sol(atoms, 4)} ${token.symbol}` : solText(value),
      action: <MoreLink href="/app/earn">Unstake</MoreLink>,
    });
  }

  if (account.status === "latched") {
    const lamports = BigInt(account.collateralLamports);
    lines.push({
      key: "latched",
      logo: "phoenix",
      label: "Latched",
      detail: `In your Phoenix account, holding ${usd(account.heldValueMicroUsd)}`,
      lamports,
      microUsd: BigInt(account.heldValueMicroUsd),
      shown: solText(lamports),
      action: <MoreLink href="/app">Unlatch</MoreLink>,
    });
  } else if (account.status === "reserve" && BigInt(account.reserveLamports) > 0n) {
    const lamports = BigInt(account.reserveLamports);
    lines.push(
      account.autopilot
        ? {
            key: "ready",
            logo: "phoenix",
            label: "Ready for autopilot",
            detail: "In your Phoenix account, so autopilot can latch it",
            lamports,
            microUsd: worth(lamports),
            shown: solText(lamports),
          }
        : {
            key: "waiting",
            logo: "phoenix",
            label: "Waiting to come back",
            detail: "In your Phoenix account, not latched",
            lamports,
            microUsd: worth(lamports),
            shown: solText(lamports),
            action: canAct ? <BringBack settling={false} onChanged={onChanged} /> : undefined,
          },
    );
  } else if (account.status === "cash" && BigInt(account.usdcMicroUsd) > 0n) {
    lines.push({
      key: "cash",
      logo: "phoenix",
      label: "Dollars left",
      detail: "In your Phoenix account, used toward your next latch",
      lamports: 0n,
      microUsd: BigInt(account.usdcMicroUsd),
      shown: usd(account.usdcMicroUsd),
    });
  } else if (account.status === "settling" && BigInt(account.debtMicroUsd) > 0n) {
    lines.push({
      key: "fees",
      logo: "phoenix",
      label: "Fees to settle",
      detail: "Taken from your SOL in Phoenix before the rest comes back",
      lamports: 0n,
      microUsd: -BigInt(account.debtMicroUsd),
      shown: `-${usd(account.debtMicroUsd)}`,
      action: <MoreLink href="/app">Settle on Latch</MoreLink>,
    });
  }

  const totalLamports = lines.reduce((sum, line) => sum + line.lamports, 0n);
  const dollars = lines.every((line) => line.microUsd !== null) ? lines.reduce((sum, line) => sum + (line.microUsd ?? 0n), 0n) : null;

  return (
    <section id="funds" aria-labelledby="funds-title" className={`${panel} lift scroll-mt-24 md:col-span-2`}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="funds-title" className="font-display text-[17px] leading-tight font-medium tracking-[-0.015em]">
          Your funds
        </h2>
        {!staking && <span className="text-xs text-muted">Staked SOL shows once signed in</span>}
      </div>
      {lines.length === 0 ? (
        <p className="mt-3 text-sm text-muted">Nothing here yet. Add SOL to your wallet to start.</p>
      ) : (
        <ul className="mt-2">
          {lines.map((line) => (
            <li key={line.key} className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 border-t border-line py-3 first:border-t-0">
              <TokenLogo name={line.logo} size={28} />
              <div className="min-w-0">
                <p className="text-[14.5px] font-semibold">{line.label}</p>
                <p className="text-[12.5px] text-muted">{line.detail}</p>
              </div>
              <div className="tabular text-right">
                <p className="text-[14.5px] font-semibold whitespace-nowrap">{line.shown}</p>
                {line.lamports > 0n && line.microUsd !== null && <p className="text-[12.5px] text-muted">{usd(line.microUsd)}</p>}
              </div>
              {line.action && (
                <div className="col-start-2 col-end-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-sky-ink">{line.action}</div>
              )}
            </li>
          ))}
          <li className="tabular flex items-baseline justify-between gap-3 border-t border-ink/15 pt-3">
            <span className="text-[14.5px] font-semibold">Total</span>
            <span className="text-right">
              <span className="font-display text-[22px] font-medium tracking-[-0.02em]">{solText(totalLamports)}</span>
              {dollars !== null && <span className="ml-2 text-sm text-muted">{usd(dollars)}</span>}
            </span>
          </li>
        </ul>
      )}
      <p className="mt-3 border-t border-line pt-3 text-[12.5px] leading-relaxed text-muted">
        Only your wallet can withdraw from your Phoenix account. Turning autopilot off does not move SOL; Bring it back does.
      </p>
    </section>
  );
}
