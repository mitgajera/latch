"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { APP_TABS, tabIndex } from "./nav-tabs";

// Outline and filled versions of each tab icon; the filled one pops in when the tab is current.
export const TAB_ICONS: { outline: ReactNode; filled: ReactNode }[] = [
  {
    outline: <path d="M3.5 10.2 12 3.8l8.5 6.4V19a1.5 1.5 0 0 1-1.5 1.5h-4v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5H5A1.5 1.5 0 0 1 3.5 19z" />,
    filled: <path d="M3.5 10.2 12 3.8l8.5 6.4V19a1.5 1.5 0 0 1-1.5 1.5h-4v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5H5A1.5 1.5 0 0 1 3.5 19z" fill="currentColor" />,
  },
  {
    outline: (
      <>
        <path d="M12 3 19.5 5.8v5.7c0 4.6-3.1 8-7.5 9.5-4.4-1.5-7.5-4.9-7.5-9.5V5.8z" />
        <path d="m8.8 12 2.3 2.3 4.3-4.6" />
      </>
    ),
    filled: (
      <>
        <path d="M12 3 19.5 5.8v5.7c0 4.6-3.1 8-7.5 9.5-4.4-1.5-7.5-4.9-7.5-9.5V5.8z" fill="currentColor" />
        <path d="m8.8 12 2.3 2.3 4.3-4.6" stroke="var(--color-mint)" />
      </>
    ),
  },
  {
    outline: (
      <>
        <path d="M3.5 17c2.5 0 3-4 5.5-4s3 2.5 5.5 2.5S18 9 20.5 7" />
        <path d="M16.5 6.5h4v4" />
        <path d="M3.5 20.5h17" opacity=".4" />
      </>
    ),
    filled: (
      <>
        <path d="M3.5 17c2.5 0 3-4 5.5-4s3 2.5 5.5 2.5S18 9 20.5 7V20.5h-17z" fill="currentColor" stroke="none" opacity=".25" />
        <path d="M3.5 17c2.5 0 3-4 5.5-4s3 2.5 5.5 2.5S18 9 20.5 7" strokeWidth={2} />
        <path d="M16.5 6.5h4v4" strokeWidth={2} />
      </>
    ),
  },
  {
    outline: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="4.5" />
        <path d="M8 9.5h8M8 12.5h8M8 15.5h4.5" />
      </>
    ),
    filled: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="4.5" fill="currentColor" />
        <path d="M8 9.5h8M8 12.5h8M8 15.5h4.5" stroke="var(--color-mint)" />
      </>
    ),
  },
  {
    outline: (
      <>
        <circle cx="12" cy="8.8" r="3.7" />
        <path d="M5.4 19.6c.9-3.5 3.6-5.4 6.6-5.4s5.7 1.9 6.6 5.4" />
      </>
    ),
    filled: (
      <>
        <circle cx="12" cy="8.8" r="3.7" fill="currentColor" />
        <path d="M5.2 19.4c.9-3.6 3.6-5.6 6.8-5.6s5.9 2 6.8 5.6a1 1 0 0 1-1 1.3H6.2a1 1 0 0 1-1-1.3z" fill="currentColor" />
      </>
    ),
  },
];

function TabIcon({ children, className }: { children: ReactNode; className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`absolute inset-0 size-6 transition-[opacity,transform] duration-[200ms,350ms] ease-spring motion-reduce:transition-none ${className}`}
    >
      {children}
    </svg>
  );
}

// Phones hide the top bar's links, so they get these tabs instead. A mint pill slides to the current tab.
export function BottomNav() {
  const pathname = usePathname();
  const current = tabIndex(pathname);
  return (
    <>
      <div className="h-[calc(70px+env(safe-area-inset-bottom))] flex-none lg:hidden" aria-hidden="true" />
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 bg-paper/90 px-2 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] shadow-[0_-1px_0_var(--color-line)] backdrop-blur-[18px] backdrop-saturate-150 lg:hidden"
      >
        {current >= 0 && (
          <span
            aria-hidden="true"
            style={{ transform: `translateX(${current * 100}%)` }}
            className="pointer-events-none absolute top-1.5 left-2 h-[50px] w-[calc((100%-16px)/5)] transition-transform duration-[420ms] ease-spring motion-reduce:transition-none"
          >
            <span className="absolute inset-x-[12%] inset-y-0.5 rounded-2xl bg-mint" />
          </span>
        )}
        {APP_TABS.map((tab, i) => {
          const on = i === current;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={on ? "page" : undefined}
              className={`group relative z-[1] grid h-[50px] content-center justify-items-center gap-0.5 text-[11px] font-semibold transition-colors duration-250 ${
                on ? "text-mint-ink" : "text-muted"
              }`}
            >
              <span className="relative size-6 transition-transform duration-[260ms] ease-spring group-active:scale-90 group-active:duration-[90ms]">
                <TabIcon className={on ? "scale-[.85] opacity-0" : ""}>{TAB_ICONS[i].outline}</TabIcon>
                <TabIcon className={on ? "animate-tab-pop" : "scale-[.7] opacity-0"}>{TAB_ICONS[i].filled}</TabIcon>
              </span>
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
