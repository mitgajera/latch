"use client";

import type { ReactNode } from "react";

// The one look for a chart area that has nothing to draw yet: loading, empty, or could not load.
// It keeps the chart's footprint (pass the height classes in `className`) and shows a faint flatline,
// so the page does not jump when the chart arrives. Errors stay calm: plain words and one way out.
export function ChartState({
  kind,
  children,
  action,
  className = "",
}: {
  kind: "loading" | "empty" | "error";
  children?: ReactNode;
  action?: { label: string; onClick: () => void };
  className?: string;
}) {
  const loading = kind === "loading";
  return (
    // Loading is a polite status and an error is an alert, so a failure is heard along with its way
    // out. Empty text sits beside hints that already speak, so it stays quiet to avoid a double read.
    <div
      role={loading ? "status" : kind === "error" ? "alert" : undefined}
      aria-busy={loading || undefined}
      className={`relative flex flex-col items-center justify-center gap-3 overflow-hidden rounded-[24px] bg-paper px-6 text-center shadow-panel ${className}`}
    >
      <svg
        viewBox="0 0 900 300"
        preserveAspectRatio="none"
        aria-hidden="true"
        className={`absolute inset-0 h-full w-full ${loading ? "animate-pulse motion-reduce:animate-none" : ""}`}
      >
        {[0.16, 0.8].map((t) => (
          <line key={t} x1={24} x2={876} y1={300 * t} y2={300 * t} stroke="var(--color-grid)" vectorEffect="non-scaling-stroke" />
        ))}
        {/* Kept in the lower third so it never runs through the message. */}
        <path
          d="M24 262 L120 250 L210 257 L300 238 L390 246 L450 232 L876 232"
          fill="none"
          stroke="var(--color-line)"
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {loading ? (
        <span className="sr-only">{children ?? "Loading"}</span>
      ) : (
        <>
          <p className="relative max-w-[340px] text-sm leading-relaxed text-muted">{children}</p>
          {action && (
            <button
              type="button"
              onClick={action.onClick}
              className="relative h-10 rounded-full bg-paper px-4 text-sm font-medium text-ink shadow-pill transition-[transform,background] duration-200 ease-out hover:bg-line active:scale-[.97] motion-reduce:transition-none"
            >
              {action.label}
            </button>
          )}
        </>
      )}
    </div>
  );
}
