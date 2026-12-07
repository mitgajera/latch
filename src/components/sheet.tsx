"use client";

import { useEffect, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

const DISMISS_PX = 110;

const noop = () => () => {};
// True once running in the browser, where the sheet can be portaled to the body.
const useInBrowser = () => useSyncExternalStore(noop, () => true, () => false);

// A bottom sheet on phones and a centered dialog from 720px up. It springs in, follows the finger
// when dragged by its handle (the backdrop fades with it) and closes past a short pull. While it
// slides out it keeps showing what it showed last, so it never leaves empty. It renders into the body:
// inside an animated card, `fixed` would be relative to that card and the sheet would be clipped.
export function Sheet({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  // Left out, the sheet cannot be dismissed by the backdrop or a pull (for example while signing).
  onClose?: () => void;
  label: string;
  children: ReactNode;
}) {
  const [shown, setShown] = useState<ReactNode>(children);
  if (open && shown !== children) setShown(children);
  const [drag, setDrag] = useState<{ start: number; dy: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!onClose) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ start: event.clientY, dy: 0 });
  };
  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const dy = event.clientY - drag.start;
    // Pulling up meets resistance; pulling down tracks the finger.
    setDrag({ ...drag, dy: dy < 0 ? dy / 4 : dy });
  };
  const onUp = () => {
    if (!drag) return;
    const close = drag.dy > DISMISS_PX;
    setDrag(null);
    if (close) onClose?.();
  };

  const dy = drag?.dy ?? 0;
  const inBrowser = useInBrowser();
  if (!inBrowser) return null;
  return createPortal(
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        style={drag ? { opacity: Math.max(0, 1 - dy / 400), transition: "none" } : undefined}
        className={`fixed inset-0 z-50 bg-ink/40 transition-opacity duration-400 ease-sheet ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        inert={!open}
        style={drag ? { transform: `translateY(${dy}px)`, transition: "none" } : undefined}
        className={`fixed inset-x-0 bottom-0 z-[51] max-h-[92vh] overflow-auto rounded-t-[28px] bg-paper px-5 pt-2 pb-[calc(20px+env(safe-area-inset-bottom))] shadow-[0_-20px_60px_-20px_rgba(0,0,0,.35)] transition-[transform,visibility,opacity] ease-sheet motion-reduce:transition-none md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:w-[440px] md:rounded-[28px] md:pt-6 md:ease-spring ${
          open
            ? "visible translate-y-0 duration-[460ms,0s,250ms] md:-translate-x-1/2 md:-translate-y-1/2 md:scale-100 md:opacity-100"
            : "invisible translate-y-[105%] delay-[0s,400ms,0s] duration-[400ms,0s,250ms] md:-translate-x-1/2 md:-translate-y-[calc(50%-40px)] md:scale-[.96] md:opacity-0"
        }`}
      >
        <div
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          className={`-mx-5 grid h-[22px] touch-none place-items-center md:hidden ${onClose ? "cursor-grab" : ""}`}
        >
          <i aria-hidden="true" className="h-[5px] w-[38px] rounded-full bg-decor" />
        </div>
        {/* Keyed apart so opening mounts the content fresh and its heading takes focus. */}
        {open ? <div key="open">{children}</div> : <div key="closed">{shown}</div>}
      </div>
    </>,
    document.body,
  );
}
