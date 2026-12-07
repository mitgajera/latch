import { Fragment, useId, type ReactNode } from "react";

const PATHS = {
  cal: (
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
  earn: (
    <>
      <path d="M3.5 17c2.5 0 3-4 5.5-4s3 2.5 5.5 2.5S18 9 20.5 7" />
      <path d="M16.5 6.5h4v4" />
    </>
  ),
  stack: (
    <>
      <ellipse cx="12" cy="7" rx="7" ry="3" />
      <path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" />
    </>
  ),
  open: (
    <>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.8-1.2" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  key: (
    <>
      <circle cx="8.5" cy="15.5" r="4" />
      <path d="m11.4 12.6 7.6-7.6M16.6 7.4l2.2 2.2M14 10l1.8 1.8" />
    </>
  ),
  wallet: (
    <>
      <path d="M4.5 8V7a2.5 2.5 0 0 1 2.5-2.5h9.5V8" />
      <rect x="4" y="8" width="16" height="11.5" rx="2.8" />
      <path d="M15 13.8h2" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  out: <path d="M8 16 16 8M9.5 8H16v6.5" />,
  home: (
    <path
      d="M3.5 10.2 12 3.8l8.5 6.4V19a1.5 1.5 0 0 1-1.5 1.5h-4v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5H5A1.5 1.5 0 0 1 3.5 19z"
      fill="currentColor"
    />
  ),
  shield: <path d="M12 3 19.5 5.8v5.7c0 4.6-3.1 8-7.5 9.5-4.4-1.5-7.5-4.9-7.5-9.5V5.8z" />,
  list: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4.5" />
      <path d="M8 9.5h8M8 12.5h8M8 15.5h4.5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.8" r="3.7" />
      <path d="M5.4 19.6c.9-3.5 3.6-5.4 6.6-5.4s5.7 1.9 6.6 5.4" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS;

export function Ico({ name, className = "ico", style }: { name: IconName; className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" className={className} style={style} aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

export function LogoMark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <rect x="6" y="3" width="5.2" height="24" rx="2.6" fill="currentColor" />
      <rect x="6" y="21.8" width="17" height="5.2" rx="2.6" fill="currentColor" />
      <path d="M21.5 12.5h3.2a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3h-3.2" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function SolMark({ style }: { style?: React.CSSProperties }) {
  const gradient = `lnd-sol-${useId()}`;
  return (
    <svg viewBox="0 0 20 20" style={style} aria-hidden="true">
      <circle cx="10" cy="10" r="10" fill="#000" />
      <svg x="4.6" y="5.7" width="10.8" height="8.6" viewBox="0 0 397.7 311.7">
        <defs>
          <linearGradient id={gradient} x1="360.88" y1="351.46" x2="141.21" y2="-69.29" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#00FFA3" />
            <stop offset="1" stopColor="#DC1FFF" />
          </linearGradient>
        </defs>
        <g fill={`url(#${gradient})`}>
          <path d="M64.6 237.9c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1z" />
          <path d="M64.6 3.8C67.1 1.4 70.4 0 73.8 0h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1z" />
          <path d="M333.1 120.1c-2.4-2.4-5.7-3.8-9.2-3.8H6.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7c2.4 2.4 5.7 3.8 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1z" />
        </g>
      </svg>
    </svg>
  );
}

export type TokName = "phoenix" | "solflare" | "backpack" | "world" | "kalshi" | "polymarket" | "helius" | "jitosol" | "hsol" | "msol" | "jupsol" | "inf" | "bsol";

export function Tok({ name, className = "", style, title }: { name: TokName; className?: string; style?: React.CSSProperties; title?: string }) {
  return <span className={`tok ${className}`} title={title} style={{ backgroundImage: `url(/logos/${name}.webp)`, ...style }} />;
}

const DIGITS = Array.from({ length: 10 }, (_, d) => <span key={d}>{d}</span>);

// Text whose digits roll to their new value when it changes.
export function Roll({ text }: { text: string }): ReactNode {
  return (
    <>
      <span aria-hidden="true">
        {Array.from(text).map((ch, i) =>
          /\d/.test(ch) ? (
            <span key={i} className="dg">
              <i>{ch}</i>
              <b style={{ transform: `translateY(${-Number(ch) * 10}%)` }}>{DIGITS}</b>
            </span>
          ) : (
            <Fragment key={i}>{ch}</Fragment>
          ),
        )}
      </span>
      <span className="sr">{text}</span>
    </>
  );
}
