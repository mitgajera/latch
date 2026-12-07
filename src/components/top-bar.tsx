"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { GLYPHS, Glyph } from "./kit";
import { LogoMark } from "./logo";
import { APP_TABS, tabIndex } from "./nav-tabs";
import { PriceChip } from "./price-chip";
import { WalletAvatar } from "./wallet-avatar";
import { shortAddress, useWallet } from "./wallet";

// The desktop tab row, with a white indicator that slides to the current tab.
function TopNav({ pathname }: { pathname: string }) {
  const nav = useRef<HTMLElement>(null);
  const current = tabIndex(pathname);
  useLayoutEffect(() => {
    const root = nav.current;
    if (!root) return;
    const place = () => {
      const link = root.querySelector<HTMLElement>('[aria-current="page"]');
      root.style.setProperty("--nav-x", `${link?.offsetLeft ?? 0}px`);
      root.style.setProperty("--nav-w", `${link?.offsetWidth ?? 0}px`);
      root.style.setProperty("--nav-o", link ? "1" : "0");
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(root);
    return () => observer.disconnect();
  }, [current]);
  return (
    <nav
      ref={nav}
      aria-label="Main"
      className="relative isolate ml-[26px] hidden gap-0.5 rounded-full bg-card p-1 shadow-hairline lg:flex"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-1 left-0 -z-10 w-(--nav-w) translate-x-(--nav-x) rounded-full bg-paper opacity-(--nav-o) shadow-segment transition-[translate,width] duration-[420ms] ease-spring motion-reduce:transition-none"
      />
      {APP_TABS.map((tab, i) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={i === current ? "page" : undefined}
          className="rounded-full px-4 py-[7px] text-sm font-semibold text-muted transition-colors duration-250 hover:text-ink aria-[current=page]:text-ink"
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

function WalletMenu({ address }: { address: string }) {
  const wallet = useWallet();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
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

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  const item =
    "flex h-10 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-sm font-semibold text-ink hover:bg-card focus-visible:bg-card";
  return (
    <div ref={area} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="press tabular hidden h-9 items-center gap-2 rounded-full bg-paper pr-2.5 pl-1.5 text-[13.5px] font-semibold shadow-pill lg:flex"
      >
        <WalletAvatar address={address} />
        {shortAddress(address)}
        <Glyph className={`size-3.5 text-muted transition-transform duration-300 ease-spring ${open ? "-rotate-90" : "rotate-90"}`}>
          {GLYPHS.chev}
        </Glyph>
      </button>
      <div
        role="menu"
        aria-label="Wallet"
        className={`absolute top-[calc(100%+10px)] right-0 z-50 hidden w-[260px] origin-top-right rounded-[18px] bg-paper p-1.5 shadow-[0_0_0_1px_var(--color-line),0_24px_48px_-18px_rgba(11,11,10,.28)] transition-[opacity,transform,visibility] duration-[180ms,300ms,0ms] ease-out-expo ${
          open ? "visible opacity-100" : "invisible -translate-y-1.5 scale-[.97] opacity-0"
        } lg:block`}
      >
        <div className="flex items-center gap-2.5 px-2.5 pt-2.5 pb-3">
          <WalletAvatar address={address} className="size-9" />
          <span className="min-w-0">
            <b className="tabular block text-[14.5px] font-semibold">{shortAddress(address)}</b>
            <small className="flex items-center gap-1.5 text-xs text-muted">
              <span className="size-1.5 rounded-full bg-live" />
              {wallet.embedded ? "Latch wallet" : "Wallet app"} · Solana mainnet
            </small>
          </span>
        </div>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            void navigator.clipboard?.writeText(address).then(() => setCopied(true));
          }}
          className={item}
        >
          <Glyph className={`size-[17px] ${copied ? "text-live" : "text-muted"}`}>{copied ? GLYPHS.check : GLYPHS.copy}</Glyph>
          {copied ? "Copied" : "Copy address"}
        </button>
        <a role="menuitem" href={`https://solscan.io/account/${address}`} target="_blank" rel="noreferrer" className={item}>
          <Glyph className="size-[17px] text-muted">{GLYPHS.out}</Glyph>
          View on Solscan
        </a>
        <Link role="menuitem" href="/app/profile" onClick={() => setOpen(false)} className={item}>
          <Glyph className="size-[17px] text-muted">{GLYPHS.user}</Glyph>
          Profile and settings
        </Link>
        <hr className="mx-1.5 my-1 border-line" />
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setOpen(false);
            void wallet.logout();
          }}
          className={`${item} text-amber-ink hover:bg-amber`}
        >
          <Glyph className="size-[17px]">{GLYPHS.exit}</Glyph>
          Sign out
        </button>
      </div>
    </div>
  );
}

export function TopBar({
  priceMicroUsd,
  change24hBps = null,
  stale,
}: {
  priceMicroUsd: string | null;
  change24hBps?: number | null;
  // Left out, the price chip shows the price without claiming it is live.
  stale?: boolean;
}) {
  const wallet = useWallet();
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-30 flex-none bg-canvas/85 backdrop-blur-[16px] backdrop-saturate-150 transition-shadow duration-300 ${
        scrolled ? "shadow-[0_1px_0_var(--color-line)]" : ""
      }`}
    >
      <div className="mx-auto flex h-[60px] max-w-[1180px] items-center gap-3 px-4 min-[720px]:h-[68px] min-[720px]:px-7">
        <Link
          href="/"
          aria-label="Latch home"
          className="flex items-center gap-[9px] rounded-lg font-display text-[21px] leading-none font-semibold tracking-[-0.035em] text-ink"
        >
          <LogoMark className="size-6" />
          latch
        </Link>
        <TopNav pathname={pathname} />
        <div className="ml-auto flex items-center gap-2">
          <PriceChip priceMicroUsd={priceMicroUsd} change24hBps={change24hBps} stale={stale} />
          {wallet.address ? (
            <WalletMenu address={wallet.address} />
          ) : (
            <button
              type="button"
              onClick={wallet.login}
              disabled={!wallet.configured || !wallet.ready}
              title={wallet.configured ? undefined : "Wallet sign-in is not configured"}
              className="press h-[38px] rounded-full bg-ink px-4 text-[13.5px] font-semibold text-paper hover:bg-ink-hover disabled:cursor-not-allowed disabled:bg-disabled disabled:text-muted"
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
