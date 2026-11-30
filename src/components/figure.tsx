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
  return (
    <span aria-hidden="true">
      {chars.map((char, i) => {
        const place = chars.length - i;
        return /\d/.test(char) ? <RollingDigit key={`d${place}`} digit={Number(char)} /> : <span key={`c${place}${char}`}>{char}</span>;
      })}
    </span>
  );
}

// One digit slot: a column of 0 to 9 that slides to the current digit. The invisible copy of the
// digit gives the slot its height and baseline; clip-path (unlike overflow) clips without moving
// that baseline, so the slot lines up with the text around it. The display face has proportional
// digits only, so the slot's width also glides to the new digit's width instead of snapping.
function RollingDigit({ digit }: { digit: number }) {
  const slot = useRef<HTMLSpanElement>(null);
  const sizer = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    // In em, so the width still fits when the font size changes at a breakpoint.
    const measure = () => {
      const box = slot.current;
      const glyph = sizer.current;
      if (!box || !glyph) return;
      const size = parseFloat(getComputedStyle(box).fontSize) || 16;
      box.style.width = `${glyph.getBoundingClientRect().width / size}em`;
    };
    measure();
    let alive = true;
    // A display face that loads late changes the digit widths.
    void document.fonts?.ready.then(() => alive && measure());
    return () => {
      alive = false;
    };
  }, [digit]);
  return (
    <span
      ref={slot}
      className="relative inline-block whitespace-nowrap transition-[width] duration-[450ms] ease-out-expo [clip-path:inset(0_-0.08em)] motion-reduce:transition-none"
    >
      <span ref={sizer} className="invisible">
        {digit}
      </span>
      <span
        className="absolute inset-x-0 top-0 flex flex-col items-center transition-transform duration-[450ms] ease-out-expo motion-reduce:transition-none"
        style={{ transform: `translateY(${-digit * 10}%)` }}
      >
        {DIGITS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </span>
    </span>
  );
}
