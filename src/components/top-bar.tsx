"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Wordmark } from "./logo";
import { shortAddress, useWallet } from "./wallet";
import { usd } from "@/lib/client/format";

function NavLink({ href, current, children }: { href: string; current: boolean; children: string }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`rounded-full px-3.5 py-2 ${current ? "bg-card font-medium text-ink" : "text-muted hover:text-ink"}`}
    >
      {children}
    </Link>
  );
}

export function TopBar({ priceMicroUsd }: { priceMicroUsd: string | null }) {
  const wallet = useWallet();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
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

  return (
    <header className="flex h-16 flex-none items-center justify-between gap-3 border-b border-line px-5 lg:h-[76px] lg:px-14">
      <Link href="/" aria-label="Latch home" className="rounded-lg">
        <Wordmark />
      </Link>
      <nav className="hidden gap-1.5 text-sm md:flex" aria-label="Main">
        <NavLink href="/app" current={pathname === "/app"}>Overview</NavLink>
        <NavLink href="/app/activity" current={pathname === "/app/activity"}>Activity</NavLink>
        <NavLink href="/learn" current={pathname === "/learn"}>Learn</NavLink>
      </nav>
      <div ref={area} className="relative flex items-center gap-1 text-[13px] sm:gap-2.5">
        <span className="flex items-center gap-2 py-2 text-muted sm:px-2.5">
          <span className="size-[7px] rounded-full bg-[#23a36d] shadow-[0_0_0_4px_rgba(35,163,109,.14)]" aria-hidden="true" />
          <span className="tabular">{priceMicroUsd ? `SOL ${usd(priceMicroUsd)}` : "SOL …"}</span>
        </span>
        {wallet.address ? (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="tabular flex items-center gap-2 rounded-full bg-card py-2 pr-3.5 pl-2 font-medium hover:bg-line"
            aria-expanded={open}
          >
            <span className="size-[22px] rounded-full bg-[conic-gradient(from_120deg,#0f3d30,#cdeedd,#15306f,#0f3d30)]" aria-hidden="true" />
            {shortAddress(wallet.address)}
          </button>
        ) : (
          <button
            type="button"
            onClick={wallet.login}
            disabled={!wallet.configured || !wallet.ready}
            title={wallet.configured ? undefined : "Wallet sign-in is not configured"}
            className="h-10 rounded-full bg-ink px-4 font-medium text-paper hover:bg-[#26251f] disabled:cursor-not-allowed disabled:bg-[#d5d4cc] disabled:text-muted"
          >
            Sign in
          </button>
        )}
        {open && wallet.address && (
          <div className="absolute top-12 right-0 z-10 w-[min(300px,calc(100vw-40px))] rounded-2xl bg-paper p-4 shadow-[0_0_0_1px_var(--color-line),0_20px_40px_-20px_rgba(0,0,0,.3)]">
            <p className="text-sm font-medium">Your wallet</p>
            <p className="tabular mt-1 text-[13px] break-all text-muted">{wallet.address}</p>
            <Link
              href="/app/profile"
              onClick={() => setOpen(false)}
              className="mt-3 flex h-10 items-center justify-center rounded-xl bg-card px-3 text-sm font-medium hover:bg-line"
            >
              Profile and settings
            </Link>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => void navigator.clipboard?.writeText(wallet.address ?? "")}
                className="h-10 flex-1 rounded-xl bg-card px-3 text-sm font-medium hover:bg-line"
              >
                Copy address
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  void wallet.logout();
                }}
                className="h-10 flex-1 rounded-xl bg-ink px-3 text-sm font-medium text-paper"
              >
                Sign out
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
