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
  return <dl className={`tabular rounded-2xl bg-card px-3.5 py-1 text-sm ${className}`}>{children}</dl>;
}

export function ReviewRow({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-t border-line py-[11px] text-muted first:border-t-0">
      <dt>{label}</dt>
      <dd className="text-right font-semibold text-ink">{value}</dd>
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
  "flex w-full items-center justify-center gap-2.5 rounded-full font-medium transition-[transform,background-color,color] duration-[260ms] ease-spring active:scale-[.97] active:duration-[90ms] motion-reduce:transition-none disabled:cursor-not-allowed disabled:active:scale-100 aria-busy:cursor-progress";

export const primaryButton = `${buttonBase} bg-forest font-semibold text-mint shadow-held hover:bg-forest-hover disabled:bg-disabled disabled:text-muted disabled:shadow-none disabled:hover:bg-disabled`;

export const secondaryButton = `${buttonBase} bg-card text-ink hover:bg-line disabled:text-muted disabled:hover:bg-card`;

// The done step's single check: a mint disc whose tick draws in once. Reduced motion shows it drawn.
export function DoneMark() {
  return (
    <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-live text-white shadow-[0_0_0_0_rgba(35,163,109,.45)] motion-safe:animate-[ok-ring_900ms_var(--ease-out-expo)_both]">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" className="size-6">
        <path
          d="M5 12.5l4.5 4.5L19 7.5"
          pathLength={1}
          className="[stroke-dasharray:1] [stroke-dashoffset:0] transition-[stroke-dashoffset] delay-150 duration-500 ease-out-expo starting:[stroke-dashoffset:1] motion-reduce:transition-none"
        />
      </svg>
    </span>
  );
}

// One tappable next step under a done step, such as protecting the new latch through the next big
// moment. A whole-row button: a leading icon, a line and its detail, and an arrow.
export function SuggestionRow({
  icon,
  title,
  detail,
  onClick,
  className = "",
}: {
  icon: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex w-full items-center gap-3.5 rounded-[18px] px-4 py-3.5 text-left shadow-hairline transition-[background-color,transform] duration-200 ease-out hover:bg-card active:scale-[.99] motion-reduce:transition-none ${className}`}
    >
      <span className="flex size-10 flex-none items-center justify-center rounded-full bg-mint text-mint-ink">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-snug font-medium text-ink">{title}</span>
        {detail && <span className="tabular mt-0.5 block text-[13px] text-muted">{detail}</span>}
      </span>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="size-[18px] flex-none text-muted transition-transform duration-200 ease-out group-hover:translate-x-0.5 group-hover:text-ink motion-reduce:transition-none"
      >
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  );
}

// Waits until `from` has left the page (the screen swapped to its next view), then scrolls to the
// element with `targetId` and moves focus to it, so keyboard and screen reader users land there too.
// Gives up waiting for the swap after a few seconds and goes to the target wherever it is.
export function goToAfterSwap(from: HTMLElement | null, targetId: string, giveUpMs = 6_000) {
  const startedAt = performance.now();
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const tick = () => {
    const target = document.getElementById(targetId);
    const swapped = !from?.isConnected;
    if (!(target && swapped) && performance.now() - startedAt < giveUpMs) {
      requestAnimationFrame(tick);
      return;
    }
    if (!target) return;
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };
  requestAnimationFrame(tick);
}
