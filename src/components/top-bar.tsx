"use client";

import { useEffect, useRef, useState } from "react";
import { Wordmark } from "./logo";
import { shortAddress, useWallet } from "./wallet";
import { usd } from "@/lib/client/format";

export function TopBar({ priceMicroUsd }: { priceMicroUsd: string | null }) {
  const wallet = useWallet();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  const area = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    const onPointer = (event: PointerEvent) => {
      if (!area.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const submit = () => {
    if (wallet.connect(value)) {
      setOpen(false);
      setValue("");
      setInvalid(false);
    } else {
      setInvalid(true);
    }
  };

  return (
    <header className="flex h-16 flex-none items-center justify-between gap-3 border-b border-line px-5 lg:h-[76px] lg:px-14">
      <Wordmark />
      <nav className="hidden gap-1.5 text-sm md:flex" aria-label="Main">
        <a className="rounded-full bg-card px-3.5 py-2 font-medium text-ink" href="#" aria-current="page">Overview</a>
        <span className="rounded-full px-3.5 py-2 text-muted" title="Coming soon">Rules</span>
        <span className="rounded-full px-3.5 py-2 text-muted" title="Coming soon">Activity</span>
      </nav>
      <div ref={area} className="relative flex items-center gap-1 text-[13px] sm:gap-2.5">
        <span className="flex items-center gap-2 py-2 text-muted sm:px-2.5">
          <span className="size-[7px] rounded-full bg-[#23a36d] shadow-[0_0_0_4px_rgba(35,163,109,.14)]" aria-hidden="true" />
          <span className="tabular">{priceMicroUsd ? `SOL ${usd(priceMicroUsd)}` : "SOL …"}</span>
        </span>
        {wallet.address ? (
          <button
            type="button"
            onClick={wallet.disconnect}
            className="tabular flex items-center gap-2 rounded-full bg-card py-2 pr-3.5 pl-2 font-medium hover:bg-line"
            title="Disconnect"
          >
            <span className="size-[22px] rounded-full bg-[conic-gradient(from_120deg,#0f3d30,#cdeedd,#15306f,#0f3d30)]" aria-hidden="true" />
            {shortAddress(wallet.address)}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="h-10 rounded-full bg-ink px-4 font-medium text-paper hover:bg-[#26251f]"
            aria-expanded={open}
          >
            Connect wallet
          </button>
        )}
        {open && !wallet.address && (
          <div className="absolute top-12 right-0 z-10 w-[min(340px,calc(100vw-40px))] rounded-2xl bg-paper p-4 shadow-[0_0_0_1px_var(--color-line),0_20px_40px_-20px_rgba(0,0,0,.3)]">
            <p className="text-sm font-medium">View a wallet</p>
            <p className="mt-1 text-[13px] leading-snug text-muted">
              Wallet sign-in is coming. For now, paste an address to see what Latch would do. Nothing can be signed.
            </p>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              <input
                autoFocus
                value={value}
                onChange={(event) => {
                  setValue(event.target.value);
                  setInvalid(false);
                }}
                placeholder="Solana address"
                aria-invalid={invalid}
                className="h-10 min-w-0 flex-1 rounded-xl bg-card px-3 text-base outline-none focus-visible:outline-2 sm:text-sm"
              />
              <button type="submit" className="h-10 rounded-xl bg-ink px-3 text-sm font-medium text-paper">
                View
              </button>
            </form>
            {invalid && <p className="mt-2 text-[13px] text-amber-ink">That is not a Solana address.</p>}
          </div>
        )}
      </div>
    </header>
  );
}
