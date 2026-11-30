"use client";

import { getPhoenixTraderSubaccountAddress, resolvePhoenixBuilderAddresses, type Authority } from "@ellipsis-labs/rise";
import { address as toAddress } from "@solana/kit";
import { useEffect, useState } from "react";

// The same trader account the server reads and onboarding creates: first trader, first subaccount.
// Async so an invalid address rejects instead of throwing during render.
export async function phoenixAccountAddress(authority: string): Promise<string> {
  return getPhoenixTraderSubaccountAddress({
    authority: toAddress(authority) as Authority,
    traderPdaIndex: 0,
    subaccountIndex: 0,
    phoenixProgramAddress: resolvePhoenixBuilderAddresses().phoenixProgramAddress,
  });
}

// Derived locally, with no network call. Null while deriving or if the address is not valid.
export function usePhoenixAddress(authority: string): string | null {
  const [derived, setDerived] = useState<{ authority: string; trader: string } | null>(null);
  useEffect(() => {
    let alive = true;
    phoenixAccountAddress(authority)
      .then((trader) => alive && setDerived({ authority, trader }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [authority]);
  return derived?.authority === authority ? derived.trader : null;
}
