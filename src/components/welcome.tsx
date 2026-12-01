"use client";

import { useId, useRef, useState, useSyncExternalStore } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// The first focusable element after `element` in document order, outside it.
function nextFocusable(element: HTMLElement): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>(FOCUSABLE));
  // Skips controls hidden at this size (a phone-only or desktop-only button), which cannot take focus.
  return (
    all.find(
      (candidate) =>
        !element.contains(candidate) &&
        element.compareDocumentPosition(candidate) & Node.DOCUMENT_POSITION_FOLLOWING &&
        candidate.getClientRects().length > 0,
    ) ?? null
  );
}

export const WELCOME_KEY = "latch:welcome-dismissed";
const WELCOME_CHANGED = "latch:welcome-changed";

// Remembered only in this browser. Storage can throw (private windows, blocked site data); then the
// welcome is simply shown again next time, and a dismissal still holds for this visit.
function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(WELCOME_CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(WELCOME_CHANGED, onChange);
  };
}

function readDismissed(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeDismissed(key: string) {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // Not saved; the in-memory flag below still hides the welcome for this visit.
  }
  window.dispatchEvent(new Event(WELCOME_CHANGED));
}

// null before storage is read (on the server and during hydration).
export function useWelcomeDismissed(storageKey = WELCOME_KEY): boolean | null {
  return useSyncExternalStore(subscribe, () => readDismissed(storageKey), () => null);
}

export function showWelcomeAgain(storageKey = WELCOME_KEY) {
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // Nothing was saved, so the welcome already shows again.
  }
  window.dispatchEvent(new Event(WELCOME_CHANGED));
}

const CARDS = [
  {
    tone: "bg-mint text-mint-ink",
    soft: "text-mint-ink/75",
    title: "What a latch does",
    body: "Your SOL moves into your own Phoenix account and its dollar value holds steady. You keep the SOL and can unlatch at any time.",
  },
  {
    tone: "bg-sky text-sky-ink",
    soft: "text-sky-ink/75",
    title: "What it costs",
    body: "A small fee to latch and another to unlatch, both shown before you sign. While latched you usually earn a little each hour. When it costs instead, Latch says so.",
  },
  {
    tone: "bg-amber text-amber-ink",
    soft: "text-amber-ink/80",
    title: "What you give up",
    body: "If SOL rises, the gain is not yours: unlatching returns fewer SOL, worth the same dollars. Your latch is only at risk if SOL climbs several times over.",
  },
] as const;

// A first-run welcome for a signed-in visitor: what latching is, what it costs and what the risk is.
// The parent decides who counts as first-time (`active`, for example signed in with no latch yet);
// this component remembers the dismissal and renders nothing once dismissed.
export function Welcome({
  active,
  onDismiss,
  storageKey = WELCOME_KEY,
  className = "",
}: {
  active: boolean;
  onDismiss?: () => void;
  storageKey?: string;
  className?: string;
}) {
  // null on the server, so the welcome never flashes in before storage is read.
  const stored = useWelcomeDismissed(storageKey);
  const [closed, setClosed] = useState(false);
  const titleId = useId();
  const section = useRef<HTMLElement>(null);
  if (!active || stored !== false || closed) return null;

  // The buttons that dismiss the welcome disappear with it. So a keyboard or screen reader user is
  // not dropped at the top of the page, focus moves on to whatever comes next. `onDismiss` runs
  // afterwards and may move focus elsewhere.
  const dismiss = () => {
    const next = section.current?.contains(document.activeElement) ? nextFocusable(section.current) : null;
    setClosed(true);
    writeDismissed(storageKey);
    setTimeout(() => {
      next?.focus();
      onDismiss?.();
    });
  };

  return (
    <section
      ref={section}
      aria-labelledby={titleId}
      className={`@container rounded-[24px] bg-paper p-5 shadow-card transition-[opacity,translate] duration-500 ease-out-expo starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none sm:rounded-[28px] sm:p-[26px] ${className}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id={titleId} className="font-display text-[22px] leading-tight font-medium tracking-[-0.03em]">
            Before your first latch
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">Three things worth knowing before you sign anything.</p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss the welcome"
          className="-mt-1 -mr-1 flex size-9 flex-none items-center justify-center rounded-full text-muted transition-colors hover:bg-card hover:text-ink active:scale-95"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true" className="size-4">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      {/* Three across only when the welcome itself is wide enough, wherever the page places it. */}
      <ul className="mt-4 grid gap-2.5 @2xl:grid-cols-3">
        {CARDS.map((card) => (
          <li key={card.title} className={`rounded-[18px] px-[18px] pt-4 pb-[18px] ${card.tone}`}>
            <h3 className="text-[15px] font-medium">{card.title}</h3>
            <p className={`mt-1.5 text-sm leading-relaxed ${card.soft}`}>{card.body}</p>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={dismiss}
          className="h-10 rounded-full bg-ink px-5 text-sm font-medium text-paper transition-[transform,background] duration-200 ease-out hover:bg-ink-hover active:scale-[.97] motion-reduce:transition-none"
        >
          Got it
        </button>
      </div>
    </section>
  );
}
