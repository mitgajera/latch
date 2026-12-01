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

export type PhoenixAddress = { status: "loading" } | { status: "ready"; trader: string } | { status: "failed" };

// Derived locally, with no network call. "failed" when the wallet address is not valid.
export function usePhoenixAddress(authority: string): PhoenixAddress {
  const [derived, setDerived] = useState<{ authority: string; result: PhoenixAddress } | null>(null);
  useEffect(() => {
    let alive = true;
    phoenixAccountAddress(authority).then(
      (trader) => alive && setDerived({ authority, result: { status: "ready", trader } }),
      () => alive && setDerived({ authority, result: { status: "failed" } }),
    );
    return () => {
      alive = false;
    };
  }, [authority]);
  return derived?.authority === authority ? derived.result : { status: "loading" };
}
