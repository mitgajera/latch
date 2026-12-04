"use client";

import { Figure } from "@/components/figure";
import { container } from "./styles";
import { solPrice, useMarket } from "./use-market";

const cents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Plain facts along the bottom of the hero: where Latch runs and the price it runs on, live.
export function ProofStrip() {
  const price = solPrice(useMarket().market);
  const item = "flex items-center gap-2.5 sm:whitespace-nowrap";
  return (
    <div className="border-t border-paper/10">
      <ul className={`${container} grid grid-cols-2 gap-x-6 gap-y-3 py-5 text-[14px] text-forest-soft sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-10 sm:text-[15px]`}>
        <li className={item}>
          <span aria-hidden="true" className="size-2 flex-none rounded-full bg-live motion-safe:animate-live" />
          Live on Solana mainnet
        </li>
        <li className={item}>
          Built on
          <a href="https://phoenix.trade" target="_blank" rel="noreferrer" className="-mx-1 rounded px-1 font-medium text-paper underline decoration-paper/30 underline-offset-4 transition-colors hover:decoration-paper focus-visible:outline-mint">
            Phoenix
          </a>
        </li>
        <li className={item}>Your own account, your keys</li>
        <li className={item}>
          SOL
          {price !== null ? (
            <Figure value={price} format={(v) => cents.format(v)} animate="roll" className="font-medium text-paper" />
          ) : (
            <span className="text-forest-soft/70">loading</span>
          )}
        </li>
      </ul>
    </div>
  );
}
