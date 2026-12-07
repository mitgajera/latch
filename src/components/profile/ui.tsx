"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { btnInkSmall } from "../kit";

export function Glyph({ children, className = "size-[18px]" }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`flex-none ${className}`}
    >
      {children}
    </svg>
  );
}

export const icons = {
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  phone: (
    <>
      <rect x="6.5" y="3" width="11" height="18" rx="2.8" />
      <path d="m9.4 12 1.8 1.8 3.4-3.5" />
      <path d="M10.8 18h2.4" />
    </>
  ),
  send: <path d="M20 4 10.5 13.5M20 4l-6 16-3.5-6.5L4 10z" />,
  bolt: <path d="M13 3.5 5.5 13.5H12l-1 7 7.5-10H12z" />,
  shield: <path d="M12 3 19.5 5.8v5.7c0 4.6-3.2 8-7.5 9.5-4.3-1.5-7.5-4.9-7.5-9.5V5.8z" />,
  external: <path d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4" />,
  arrow: <path d="M9 6l6 6-6 6" />,
  mail: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
      <path d="M4 7l8 6 8-6" />
    </>
  ),
  wallet: (
    <>
      <path d="M4.5 8V7a2.5 2.5 0 0 1 2.5-2.5h9.5V8" />
      <rect x="4" y="8" width="16" height="11.5" rx="2.8" />
      <path d="M15 13.8h2" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l8-8M16 7l2.5 2.5" />
    </>
  ),
  book: <path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H19v14H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19" />,
  help: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.5a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.6M12 17h.01" />
    </>
  ),
  venue: (
    <>
      <path d="M4 20h16M6 20V10M18 20V10M10 20v-6h4v6" />
      <path d="M3.5 10L12 4l8.5 6z" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export const profilePanel = "min-w-0 animate-rise rounded-[20px] bg-paper p-[18px] shadow-panel";

export function Section({
  title,
  icon,
  description,
  action,
  fill = false,
  children,
}: {
  title: string;
  icon?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  fill?: boolean;
  children: ReactNode;
}) {
  const id = `profile-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <section aria-labelledby={id} className={`${profilePanel} ${fill ? "flex flex-col" : ""}`}>
      <div className="flex items-center justify-between gap-2.5">
        <h2 id={id} className="flex items-center gap-3 font-display text-[17px] leading-[1.2] font-medium tracking-[-0.015em]">
          {icon && <Tile>{icon}</Tile>}
          {title}
        </h2>
        {action}
      </div>
      {description && <p className="mt-1 max-w-[60ch] text-[13px] text-muted">{description}</p>}
      <div className={`mt-3 ${fill ? "flex flex-1 flex-col" : ""}`}>{children}</div>
    </section>
  );
}

export function Tile({ children, on = true }: { children: ReactNode; on?: boolean }) {
  return (
    <span className={`flex size-9 flex-none items-center justify-center rounded-xl ${on ? "bg-forest text-mint" : "bg-card text-ink-2"}`}>
      <Glyph>{children}</Glyph>
    </span>
  );
}

// A grouped list: rows divided by hairlines inside the section's panel, never a card per row.
export function Group({ children }: { children: ReactNode }) {
  return <div className="-my-1 divide-y divide-line">{children}</div>;
}

export function Row({
  icon,
  label,
  detail,
  children,
}: {
  icon?: ReactNode;
  label: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 py-[11px]">
      {icon && <Tile>{icon}</Tile>}
      <div className="min-w-0 flex-1">
        <div className="text-[14.5px] font-semibold">{label}</div>
        {detail && <div className="text-[12.5px] text-muted">{detail}</div>}
      </div>
      {children && <div className="flex flex-none items-center gap-1.5">{children}</div>}
    </div>
  );
}

export function LinkRow({ href, icon, label, detail }: { href: string; icon: ReactNode; label: string; detail: string }) {
  const external = /^https?:/.test(href);
  return (
    <a
      href={href}
      {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
      className="group -mx-3 flex min-h-14 items-center gap-3 rounded-[14px] px-3 py-[11px] hover:bg-card"
    >
      <span className="flex size-9 flex-none items-center justify-center rounded-xl bg-card text-ink-2 group-hover:bg-paper">
        <Glyph>{icon}</Glyph>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-semibold">{label}</span>
        <span className="mt-0.5 block text-[12.5px] text-muted">{detail}</span>
      </span>
      <span className="text-muted group-hover:text-ink">
        <Glyph>{external ? icons.external : icons.arrow}</Glyph>
      </span>
      {external && <span className="sr-only">(opens in a new tab)</span>}
    </a>
  );
}

const iconButton =
  "press flex size-9 flex-none items-center justify-center rounded-xl bg-card text-ink-2 hover:bg-line hover:text-ink";

export function SolscanLink({ path, label }: { path: string; label: string }) {
  return (
    <a href={`https://solscan.io/${path}`} target="_blank" rel="noreferrer" aria-label={label} title="View on Solscan" className={iconButton}>
      <Glyph>{icons.external}</Glyph>
    </a>
  );
}

type CopyState = "idle" | "copied" | "failed";

function useCopy(text: string): [CopyState, () => void] {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const copy = () => {
    const done = (next: CopyState) => {
      setState(next);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setState("idle"), 2000);
    };
    if (!navigator.clipboard) return done("failed");
    navigator.clipboard.writeText(text).then(
      () => done("copied"),
      () => done("failed"),
    );
  };
  return [state, copy];
}

export function CopyIconButton({ text, label }: { text: string; label: string }) {
  const [state, copy] = useCopy(text);
  return (
    <>
      <button type="button" onClick={copy} aria-label={label} title={label} className={iconButton}>
        <Glyph>{state === "copied" ? icons.check : icons.copy}</Glyph>
      </button>
      <span role="status" className="sr-only">
        {state === "copied" ? "Copied" : state === "failed" ? "Could not copy" : ""}
      </span>
    </>
  );
}

export function CopyButton({ text, children }: { text: string; children: string }) {
  const [state, copy] = useCopy(text);
  return (
    <>
      <button
        type="button"
        onClick={copy}
        className={btnInkSmall}
      >
        <Glyph className="size-4">{state === "copied" ? icons.check : icons.copy}</Glyph>
        {state === "copied" ? "Copied" : state === "failed" ? "Could not copy" : children}
      </button>
      {/* A live region inside a button is not announced, so it sits beside it. */}
      <span role="status" className="sr-only">
        {state === "copied" ? "Copied" : state === "failed" ? "Could not copy" : ""}
      </span>
    </>
  );
}

export function Pill({ tone, children }: { tone: "mint" | "sky" | "amber" | "plain"; children: ReactNode }) {
  const tones = {
    mint: "bg-mint text-mint-ink",
    sky: "bg-sky text-sky-ink",
    amber: "bg-amber text-amber-ink",
    plain: "bg-card text-ink-2",
  };
  return <span className={`inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>;
}

export function Shimmer({ className }: { className: string }) {
  return <span className={`block animate-pulse rounded bg-card ${className}`} />;
}
