"use client";

import { usd } from "@/lib/client/format";
import { useTweenedNumber } from "@/lib/client/motion";

// A formatter for figures that arrive as bigint or string micro-dollars. Pass Number(micro) as the
// value; doubles hold micro-dollars exactly up to about $9 billion.
export function usdFormat(options: { cents?: boolean } = {}): (microUsd: number) => string {
  return (microUsd) => usd(BigInt(Math.round(microUsd)), options);
}

// A number on screen that counts to its new value instead of jumping. The moving digits are hidden
// from screen readers, which hear only the final value. With reduced motion the new value shows at
// once.
export function Figure({
  value,
  format,
  className = "",
}: {
  value: number;
  format: (value: number) => string;
  className?: string;
}) {
  return (
    <span className={`tabular whitespace-nowrap ${className}`}>
      <CountingText value={value} format={format} />
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}

function CountingText({ value, format }: { value: number; format: (value: number) => string }) {
  const shown = useTweenedNumber(value);
  return <span aria-hidden="true">{format(shown)}</span>;
}
