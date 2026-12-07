"use client";

import type { ReactNode } from "react";
import { shortAddress } from "@/components/wallet";
import { sol, usd } from "@/lib/client/format";
import { usePhoenixAddress } from "./phoenix-address";
import { CopyIconButton, Group, icons, Pill, Row, Section, Shimmer, SolscanLink } from "./ui";
import type { Account, Loadable } from "./use-profile-data";

function statusOf(account: Account): { pill: ReactNode; detail: string } {
  switch (account.status) {
    case "new":
      return { pill: <Pill tone="plain">Not set up</Pill>, detail: "Set up for you on your first latch." };
    case "empty":
      return { pill: <Pill tone="plain">Empty</Pill>, detail: "Nothing held. Latch again any time." };
    case "latched":
      return {
        pill: <Pill tone="mint">Latched</Pill>,
        detail: `${sol(account.shortLamports, 4)} SOL holding ${usd(account.heldValueMicroUsd)}.`,
      };
    case "reserve":
      return account.autopilot
        ? {
            pill: <Pill tone="mint">Autopilot</Pill>,
            detail: `${sol(account.reserveLamports, 4)} SOL ready for autopilot to latch.`,
          }
        : {
            pill: <Pill tone="amber">Leftover</Pill>,
            detail: `${sol(account.reserveLamports, 4)} SOL held back after your last unlatch.`,
          };
    case "cash":
      return {
        pill: <Pill tone="amber">Leftover</Pill>,
        detail: `${usd(account.usdcMicroUsd)} left from your last unlatch, used toward your next latch.`,
      };
    case "settling":
      return {
        pill: <Pill tone="amber">One step left</Pill>,
        detail: `${usd(account.debtMicroUsd)} in fees to settle from your SOL. Finish it from the Latch screen.`,
      };
  }
}

export function PhoenixSection({ address, account }: { address: string; account: Loadable<Account> }) {
  const derived = usePhoenixAddress(address);
  const trader = derived.status === "ready" ? derived.trader : null;
  const status = account.status === "ready" ? statusOf(account.value) : null;

  return (
    <Section
      title="Your Phoenix account"
      description="Latch keeps your SOL in your own account on Phoenix. Only your wallet can withdraw from it."
    >
      <Group>
        <Row
          icon={icons.venue}
          label="Account"
          detail={
            trader ? (
              <span className="tabular" title={trader}>
                {shortAddress(trader)}
              </span>
            ) : derived.status === "failed" ? (
              <span role="alert" className="text-amber-ink">
                We could not work out this account from your wallet address.
              </span>
            ) : (
              <Shimmer className="mt-1 h-3.5 w-24" />
            )
          }
        >
          {trader && (
            <>
              <CopyIconButton text={trader} label="Copy Phoenix account address" />
              <SolscanLink path={`account/${trader}`} label="View Phoenix account on Solscan" />
            </>
          )}
        </Row>
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-[11px]">
          <div className="min-w-0 flex-1 basis-[160px]">
            <p className="text-[14.5px] font-semibold">Status</p>
            <p className="tabular mt-0.5 text-[12.5px] text-muted">
              {status ? status.detail : account.status === "error" ? "We could not read your account right now." : <Shimmer className="mt-1 h-3.5 w-48" />}
            </p>
          </div>
          {status?.pill}
        </div>
      </Group>
    </Section>
  );
}
