"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usd } from "@/lib/client/format";
import { useReducedMotion, useTweenedNumber } from "@/lib/client/motion";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

// A formatter for figures that arrive as bigint or string micro-dollars. Pass Number(micro) as the
// value; doubles hold micro-dollars exactly up to about $9 billion.
export function usdFormat(options: { cents?: boolean } = {}): (microUsd: number) => string {
  return (microUsd) => usd(BigInt(Math.round(microUsd)), options);
}

// A number on screen that moves to its new value instead of jumping.
//
// "count" (the default) counts through the values in between. Use it for figures in the system
//   face that the user's own input changes, such as an amount or a date.
// "roll" rolls only the digits that changed, like a departures board. Use it for live figures that
//   tick on their own, such as the SOL price, and for any figure in the display face: General Sans
//   has proportional digits only, so counting there would make the text wobble in width.
//
// "enter" counts up from zero once when it mounts (about 600ms, easing out), then rolls like "roll".
//   Use it for a running total the user comes back to, such as what a latch has earned so far.
//
// `cents="small"` sets the cents (".18") smaller and raised against the dollars, for hero figures.
//
// The moving digits are hidden from screen readers, which hear only the final value. With reduced
// motion the new value shows at once.
export function Figure({
  value,
  format,
  animate = "count",
  cents = "inline",
  className = "",
}: {
  value: number;
  format: (value: number) => string;
  animate?: "count" | "roll" | "enter";
  cents?: "inline" | "small";
  className?: string;
}) {
  const text = format(value);
  const small = cents === "small";
  return (
    <span className={`tabular whitespace-nowrap ${className}`}>
      {animate === "roll" ? (
        <RollingText text={text} smallCents={small} />
      ) : animate === "enter" ? (
        <EnteringText value={value} format={format} smallCents={small} />
      ) : (
        <CountingText value={value} format={format} smallCents={small} />
      )}
      <span className="sr-only">{text}</span>
    </span>
  );
}

// Where the cents start in a formatted figure: the last "." followed only by digits, or -1.
function centsAt(text: string): number {
  const match = /\.\d+$/.exec(text);
  return match ? match.index : -1;
}

// Half size, lifted so the top of the cents lines up with the top of the dollars.
function SmallCents({ children }: { children: ReactNode }) {
  return <span className="text-[0.5em] align-[0.7em]">{children}</span>;
}

function PlainText({ text, smallCents }: { text: string; smallCents: boolean }) {
  const at = smallCents ? centsAt(text) : -1;
  if (at < 0) return <span aria-hidden="true">{text}</span>;
  return (
    <span aria-hidden="true">
      {text.slice(0, at)}
      <SmallCents>{text.slice(at)}</SmallCents>
    </span>
  );
}

function CountingText({ value, format, smallCents }: { value: number; format: (value: number) => string; smallCents: boolean }) {
  const shown = useTweenedNumber(value);
  return <PlainText text={format(shown)} smallCents={smallCents} />;
}

const ENTER_MS = 600;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

// Counts from zero to the value once, then hands over to the rolling digits for every later change.
function EnteringText({ value, format, smallCents }: { value: number; format: (value: number) => string; smallCents: boolean }) {
  const reduce = useReducedMotion();
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (reduce) return;
    let frame = 0;
    const startedAt = performance.now();
    const step = (now: number) => {
      const next = Math.min((now - startedAt) / ENTER_MS, 1);
      setProgress(next);
      if (next < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [reduce]);
  if (reduce || progress >= 1) return <RollingText text={format(value)} smallCents={smallCents} />;
  return <PlainText text={format(value * easeOutCubic(progress))} smallCents={smallCents} />;
}

// Characters are keyed by their place counted from the right, so the ones digit stays the ones digit
// when the number grows a digit, and only digits whose value changed move.
function RollingText({ text, smallCents = false }: { text: string; smallCents?: boolean }) {
  const chars = Array.from(text);
  const at = smallCents ? centsAt(text) : -1;
  const slot = (char: string, i: number) => {
    const place = chars.length - i;
    return /\d/.test(char) ? <RollingDigit key={`d${place}`} digit={Number(char)} /> : <span key={`c${place}${char}`}>{char}</span>;
  };
  // Not selectable, so copying the figure takes the plain value beside it, not ten digits a slot.
  return (
    <span aria-hidden="true" className="select-none">
      {at < 0 ? (
        chars.map(slot)
      ) : (
        <>
          {chars.slice(0, at).map(slot)}
          <SmallCents>{chars.slice(at).map((char, i) => slot(char, at + i))}</SmallCents>
        </>
      )}
    </span>
  );
}

// The width of the slot's own invisible digit, in em, so it still fits when the font size changes
// at a breakpoint. Measuring the real glyph keeps everything the browser applies to it: tabular
// figures where the face has them, letter spacing in every engine. An ancestor transform (a scale
// during an entrance, say) is divided out using the slot's layout height. Null while the slot is
// not laid out (a hidden parent); it then keeps its natural width until the next measure.
function digitWidthEm(slot: HTMLElement): number | null {
  const glyph = slot.firstElementChild;
  const size = parseFloat(getComputedStyle(slot).fontSize);
  if (!glyph || !size || !slot.offsetHeight) return null;
  const scale = slot.getBoundingClientRect().height / slot.offsetHeight || 1;
  return glyph.getBoundingClientRect().width / scale / size;
}

// One digit slot: a column of 0 to 9 that slides to the current digit. The invisible copy of the
// digit gives the slot its height and baseline; clip-path (unlike overflow) clips without moving
// that baseline, so the slot lines up with the text around it. The column sits in an absolute box
// that clips it vertically, since clip-path alone still lets the hidden digits stretch a scrolling
// parent such as a sheet. The display face has proportional
// digits only, so the slot's width also glides to the new digit's width instead of snapping.
function RollingDigit({ digit }: { digit: number }) {
  const slot = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const box = slot.current;
    if (!box) return;
    const measure = () => {
      const width = digitWidthEm(box);
      if (width !== null) box.style.width = `${width}em`;
    };
    measure();
    // A face that finishes loading later changes the digit widths.
    document.fonts?.addEventListener("loadingdone", measure);
    return () => document.fonts?.removeEventListener("loadingdone", measure);
  }, [digit]);
  return (
    <span
      ref={slot}
      className="relative inline-block whitespace-nowrap transition-[width] duration-[260ms] ease-out-expo [clip-path:inset(0_-0.08em)] motion-reduce:transition-none"
    >
      <span className="invisible">{digit}</span>
      <span aria-hidden="true" className="absolute inset-0 overflow-y-clip">
        <span
          className="absolute inset-x-0 top-0 flex flex-col items-center transition-transform duration-[260ms] ease-out-expo motion-reduce:transition-none"
          style={{ transform: `translateY(${-digit * 10}%)` }}
        >
          {DIGITS.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </span>
      </span>
    </span>
  );
}
