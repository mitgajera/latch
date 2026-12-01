"use client";

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { solscanTx } from "./flow-copy";

// Shared pieces for the review and done steps of the Latch and Unlatch flows.

// A step fades in when it mounts. Key it by step so each step change remounts it.
// Reduced motion skips the fade.
export function FlowStep({
  label,
  onEscape,
  children,
  className = "",
}: {
  label: string;
  onEscape?: () => void;
  children: ReactNode;
  className?: string;
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape" || !onEscape) return;
    event.stopPropagation();
    onEscape();
  };
  return (
    <section
      aria-label={label}
      onKeyDown={onKeyDown}
      className={`transition-opacity duration-200 ease-out starting:opacity-0 motion-reduce:transition-none ${className}`}
    >
      {children}
    </section>
  );
}

// The step heading takes focus when the step opens and again whenever `focusKey` changes (for example
// when signing starts and the focused button turns disabled), so keyboard and screen reader users
// always land on the current step.
export function StepHeading({
  children,
  focusKey,
  className = "",
}: {
  children: ReactNode;
  focusKey?: string;
  className?: string;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [focusKey]);
  return (
    <h3 ref={ref} tabIndex={-1} className={`font-display text-[22px] font-medium tracking-[-0.03em] outline-none ${className}`}>
      {children}
    </h3>
  );
}

export function ReviewList({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <dl className={`tabular text-sm ${className}`}>{children}</dl>;
}

export function ReviewRow({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-t border-line py-[11px] text-muted first:border-t-0">
      <dt>{label}</dt>
      <dd className="text-right font-medium text-ink">{value}</dd>
    </div>
  );
}

// Announces status changes such as "Confirm in your wallet" without moving focus. The busy button
// already shows the same words, so this is for screen readers only.
export function FlowStatus({ text }: { text: string | null }) {
  return (
    <p role="status" aria-live="polite" className="sr-only">
      {text}
    </p>
  );
}

export function SolscanLink({ signature, className = "" }: { signature: string; className?: string }) {
  return (
    <a
      href={solscanTx(signature)}
      target="_blank"
      rel="noreferrer"
      className={`font-medium underline underline-offset-2 ${className}`}
    >
      View on Solscan<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

// Moves focus back to the element that opened a step once the step closes.
export function useReturnFocus<T extends HTMLElement>(open: boolean) {
  const target = useRef<T>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) target.current?.focus();
    wasOpen.current = open;
  }, [open]);
  return target;
}

// Button states shared by every full-width action: a darker hover, a small press, a muted disabled
// look that neither hovers nor presses, and the global focus ring. A busy button keeps the progress
// cursor so it reads as working, not broken.
const buttonBase =
  "flex w-full items-center justify-center gap-2.5 rounded-full font-medium transition-[transform,background-color,color] duration-200 ease-out active:scale-[.98] motion-reduce:transition-none disabled:cursor-not-allowed disabled:active:scale-100 aria-busy:cursor-progress";

export const primaryButton = `${buttonBase} bg-ink text-paper hover:bg-ink-hover disabled:bg-disabled disabled:text-muted disabled:hover:bg-disabled`;

export const secondaryButton = `${buttonBase} bg-card text-ink hover:bg-line disabled:text-muted disabled:hover:bg-card`;
