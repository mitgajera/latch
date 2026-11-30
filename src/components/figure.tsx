"use client";

import { useLayoutEffect, useRef } from "react";
import { usd } from "@/lib/client/format";
import { useTweenedNumber } from "@/lib/client/motion";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

// A formatter for figures that arrive as bigint or string micro-dollars. Pass Number(micro) as the
// value; doubles hold micro-dollars exactly up to about $9 billion.
export function usdFormat(options: { cents?: boolean } = {}): (microUsd: number) => string {
  return (microUsd) => usd(BigInt(Math.round(microUsd)), options);
}

// A number on screen that moves to its new value instead of jumping.
//
// "count" (the default) counts through the values in between. Use it where the user's own input
//   changes the figure: an amount, a date, a slider.
// "roll" rolls only the digits that changed, like a departures board. Use it for live figures that
//   tick on their own, such as the SOL price.
//
// The moving digits are hidden from screen readers, which hear only the final value. With reduced
// motion the new value shows at once.
export function Figure({
  value,
  format,
  animate = "count",
  className = "",
}: {
  value: number;
  format: (value: number) => string;
  animate?: "count" | "roll";
  className?: string;
}) {
  const text = format(value);
  return (
    <span className={`tabular whitespace-nowrap ${className}`}>
      {animate === "roll" ? <RollingText text={text} /> : <CountingText value={value} format={format} />}
      <span className="sr-only">{text}</span>
    </span>
  );
}

function CountingText({ value, format }: { value: number; format: (value: number) => string }) {
  const shown = useTweenedNumber(value);
  return <span aria-hidden="true">{format(shown)}</span>;
}

// Characters are keyed by their place counted from the right, so the ones digit stays the ones digit
// when the number grows a digit, and only digits whose value changed move.
function RollingText({ text }: { text: string }) {
  const chars = Array.from(text);
  // Not selectable, so copying the figure takes the plain value beside it, not ten digits a slot.
  return (
    <span aria-hidden="true" className="select-none">
      {chars.map((char, i) => {
        const place = chars.length - i;
        return /\d/.test(char) ? <RollingDigit key={`d${place}`} digit={Number(char)} /> : <span key={`c${place}${char}`}>{char}</span>;
      })}
    </span>
  );
}

let canvas: CanvasRenderingContext2D | null | undefined;

// The width of one digit in the element's own font, in em, so it still fits when the font size
// changes at a breakpoint. Measured on a canvas, so ancestor transforms and hidden parents do not
// skew it. Null when no canvas is available; the slot then keeps its natural width.
function digitWidthEm(element: HTMLElement, digit: number): number | null {
  canvas ??= document.createElement("canvas").getContext("2d");
  if (!canvas) return null;
  const style = getComputedStyle(element);
  const size = parseFloat(style.fontSize);
  if (!size) return null;
  canvas.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  canvas.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
  return canvas.measureText(String(digit)).width / size;
}

// One digit slot: a column of 0 to 9 that slides to the current digit. The invisible copy of the
// digit gives the slot its height and baseline; clip-path (unlike overflow) clips without moving
// that baseline, so the slot lines up with the text around it. The display face has proportional
// digits only, so the slot's width also glides to the new digit's width instead of snapping.
function RollingDigit({ digit }: { digit: number }) {
  const slot = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const box = slot.current;
    if (!box) return;
    const measure = () => {
      const width = digitWidthEm(box, digit);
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
      <span
        className="absolute inset-x-0 top-0 flex flex-col items-center transition-transform duration-[260ms] ease-out-expo motion-reduce:transition-none"
        style={{ transform: `translateY(${-digit * 10}%)` }}
      >
        {DIGITS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </span>
    </span>
  );
}
