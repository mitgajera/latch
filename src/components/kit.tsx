"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

// A two-tone screen heading: a muted line that sets the scene, then the plain statement.
export function Title({ lead, children, id, className = "" }: { lead?: ReactNode; children: ReactNode; id?: string; className?: string }) {
  return (
    <h1
      id={id}
      className={`font-display text-[28px] leading-[1.06] font-medium tracking-[-0.032em] text-balance min-[720px]:text-[38px] lg:text-[46px] ${className}`}
    >
      {lead && <span className="block text-muted">{lead}</span>}
      <span className="block">{children}</span>
    </h1>
  );
}

export const panel = "min-w-0 rounded-[20px] bg-paper p-[18px] shadow-panel";

export { btnForest, btnInk, btnInkSmall, btnLine, btnMint } from "./buttons";
export const card = "min-w-0 rounded-[24px] bg-paper shadow-card";

export function PanelHead({ title, children, className = "" }: { title: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={`mb-3 flex items-center justify-between gap-2.5 ${className}`}>
      <h2 className="font-display text-[17px] leading-[1.2] font-medium tracking-[-0.015em]">{title}</h2>
      {children}
    </div>
  );
}

export function Tag({ on = false, children, className = "" }: { on?: boolean; children: ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap ${
        on ? "bg-mint text-mint-ink" : "bg-card text-ink-2"
      } ${className}`}
    >
      {children}
    </span>
  );
}

// An iOS style switch: the knob springs across and stretches a little while pressed.
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group relative h-[31px] w-[51px] flex-none rounded-full bg-disabled transition-colors duration-250 aria-checked:bg-forest disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className="absolute top-0.5 left-0.5 h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,.15),0_1px_1px_rgba(0,0,0,.16)] transition-[transform,width] duration-[420ms,200ms] ease-spring group-active:w-[33px] group-aria-checked:translate-x-5 group-aria-checked:group-active:translate-x-3.5 motion-reduce:transition-none"
      />
    </button>
  );
}

// Segmented buttons with an indicator that slides to the chosen one.
// Puts one pill under whichever button in the group is pressed or checked, and slides it there when that
// changes. The group must be `relative isolate`; the pill measures the button, so it works for rows of
// any widths and for grids. It appears in place on first paint and only animates moves after that.
export function useSlidingPill<T extends HTMLElement>(selected: unknown) {
  const group = useRef<T>(null);
  useLayoutEffect(() => {
    const root = group.current;
    if (!root) return;
    const place = () => {
      const chosen = root.querySelector<HTMLElement>('[aria-pressed="true"], [aria-checked="true"]');
      root.style.setProperty("--pill-o", chosen ? "1" : "0");
      if (!chosen) return;
      root.style.setProperty("--pill-x", `${chosen.offsetLeft}px`);
      root.style.setProperty("--pill-y", `${chosen.offsetTop}px`);
      root.style.setProperty("--pill-w", `${chosen.offsetWidth}px`);
      root.style.setProperty("--pill-h", `${chosen.offsetHeight}px`);
    };
    place();
    const frame = requestAnimationFrame(() => root.setAttribute("data-pill-ready", ""));
    const observer = new ResizeObserver(place);
    observer.observe(root);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [selected]);
  return group;
}

// The pill itself. Pass the radius and fill when they differ from a white round segment.
export function SlidingPill({ className = "rounded-full bg-paper shadow-segment" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute top-0 left-0 -z-10 h-(--pill-h) w-(--pill-w) translate-x-(--pill-x) translate-y-(--pill-y) opacity-[var(--pill-o,0)] motion-safe:in-data-pill-ready:transition-[translate,width,height,opacity] motion-safe:in-data-pill-ready:duration-[380ms] motion-safe:in-data-pill-ready:ease-spring ${className}`}
    />
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className = "",
}: {
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  const group = useSlidingPill<HTMLDivElement>(value);
  return (
    <div ref={group} role="group" aria-label={label} className={`relative isolate inline-flex rounded-full bg-card p-[3px] ${className}`}>
      <SlidingPill />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className="rounded-full px-[11px] py-[5px] text-[12.5px] font-semibold text-muted transition-colors duration-250 aria-pressed:text-ink"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const LOGOS = {
  sol: "Solana",
  jitosol: "JitoSOL",
  hsol: "hSOL",
  msol: "mSOL",
  jupsol: "JupSOL",
  inf: "INF",
  bsol: "bSOL",
  phoenix: "Phoenix",
  pacifica: "Pacifica",
  backpack: "Backpack",
  jupiter: "Jupiter",
  kalshi: "Kalshi",
  polymarket: "Polymarket",
  world: "World",
  helius: "Helius",
  solflare: "Solflare",
} as const;
export type LogoName = keyof typeof LOGOS;

// A token, venue or market logo from /public/logos, round with a faint ring.
export function TokenLogo({ name, size = 24, label = false }: { name: LogoName; size?: number; label?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny local webp files; next/image adds nothing here.
    <img
      src={`/logos/${name}.webp`}
      alt={label ? LOGOS[name] : ""}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="flex-none rounded-full bg-paper shadow-[0_0_0_1px_rgba(11,11,10,.08)]"
    />
  );
}

// The logo for a known odds source name, or null.
export function sourceLogo(source: string): LogoName | null {
  const key = source.toLowerCase();
  if (key.includes("kalshi")) return "kalshi";
  if (key.includes("polymarket")) return "polymarket";
  if (key.includes("world")) return "world";
  return null;
}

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

export const GLYPHS = {
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="3" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
      <rect x="7.8" y="12.8" width="3.4" height="3.4" rx=".9" fill="currentColor" stroke="none" />
    </>
  ),
  odds: (
    <>
      <path d="M4.5 16a7.5 7.5 0 1 1 15 0" />
      <path d="m12 16 3.6-4.6" />
      <circle cx="12" cy="16" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  floor: (
    <>
      <path d="M12 4.5v9m-3.6-3.6L12 13.5l3.6-3.6" />
      <path d="M5 18.5h14" />
    </>
  ),
  guard: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M10 9.5v5M14 9.5v5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  open: (
    <>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.8-1.2" />
    </>
  ),
  bolt: <path d="M13 3.5 5.5 13.5H12l-1 7 7.5-10H12z" />,
  stack: <path d="m12 4 8.5 4.25L12 12.5 3.5 8.25zM3.5 12.5 12 16.75l8.5-4.25M3.5 16.5 12 20.75l8.5-4.25" />,
  chev: <path d="m9 6 6 6-6 6" />,
  arrow: <path d="M8 16 16 8M9.5 8H16v6.5" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  exit: (
    <>
      <path d="M14 4.5h3.5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H14" />
      <path d="M10.5 8 6.5 12l4 4M6.5 12H15" />
    </>
  ),
  out: (
    <>
      <path d="M13.5 4.5h6v6M19.5 4.5 11 13" />
      <path d="M17.5 13.5v4a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h4" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.8" r="3.7" />
      <path d="M5.4 19.6c.9-3.5 3.6-5.4 6.6-5.4s5.7 1.9 6.6 5.4" />
    </>
  ),
} as const;
