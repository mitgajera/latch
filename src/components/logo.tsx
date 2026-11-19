export function LogoMark({ className = "size-[26px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="6" y="3" width="5.2" height="24" rx="2.6" fill="currentColor" />
      <rect x="6" y="21.8" width="17" height="5.2" rx="2.6" fill="currentColor" />
      <path
        d="M21.5 14.5h3.2a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3h-3.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5 font-display text-[22px] font-semibold tracking-[-0.035em]">
      <LogoMark />
      latch
    </span>
  );
}
