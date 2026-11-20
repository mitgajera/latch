import { sol, usd } from "@/lib/client/format";
import { formatDecimal } from "@/lib/latch/units";

const LAMPORTS_PER_SOL = 1_000_000_000n;
const MICRO = 1_000_000n;

// Bounds for what a share card will claim. Anything outside is treated as junk, not clamped,
// so the card never shows a number nobody typed.
export const SHARE_LIMITS = {
  maxLamports: 100_000n * LAMPORTS_PER_SOL,
  maxPriceMicroUsd: 10_000n * MICRO,
} as const;

const SHARE_KEYS = new Set(["sol", "price", "value"]);

export interface ShareCard {
  lamports: bigint;
  priceMicroUsd: bigint;
  valueMicroUsd: bigint;
}

// Parses a plain decimal ("5", "148.2", "0.125"). Extra fraction digits beyond `decimals` are
// clamped off (rounded down); anything that is not a plain decimal is rejected.
export function parseScaled(input: string | null, decimals: number): bigint | null {
  if (input === null) return null;
  const match = /^(\d{1,12})(?:\.(\d{1,18}))?$/.exec(input.trim());
  if (!match) return null;
  const [, whole, fraction = ""] = match;
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fraction.slice(0, decimals).padEnd(decimals, "0"));
}

// The card's value must be close to amount times price (within 1%), so a link cannot pair a small
// amount with a made up dollar figure. When value is missing it is computed. Unknown or repeated
// keys are rejected so each card has one URL and caches cannot be dodged with junk parameters.
export function parseShareCard(params: URLSearchParams): ShareCard | null {
  const keys = [...params.keys()];
  if (keys.some((key) => !SHARE_KEYS.has(key)) || new Set(keys).size !== keys.length) return null;
  const lamports = parseScaled(params.get("sol"), 9);
  const priceMicroUsd = parseScaled(params.get("price"), 6);
  if (lamports === null || priceMicroUsd === null) return null;
  if (lamports <= 0n || lamports > SHARE_LIMITS.maxLamports) return null;
  if (priceMicroUsd <= 0n || priceMicroUsd > SHARE_LIMITS.maxPriceMicroUsd) return null;

  const expected = (lamports * priceMicroUsd) / LAMPORTS_PER_SOL;
  if (expected < 10_000n) return null; // under one cent
  const rawValue = params.get("value");
  if (rawValue === null) return { lamports, priceMicroUsd, valueMicroUsd: expected };
  const valueMicroUsd = parseScaled(rawValue, 6);
  if (valueMicroUsd === null || valueMicroUsd <= 0n) return null;
  const gap = valueMicroUsd > expected ? valueMicroUsd - expected : expected - valueMicroUsd;
  if (gap * 100n > expected) return null;
  return { lamports, priceMicroUsd, valueMicroUsd };
}

function trimZeros(text: string): string {
  return text.includes(".") ? text.replace(/\.?0+$/, "") : text;
}

// Exact to the lamport so a tiny amount never reads as "0 SOL", with trailing zeros trimmed.
export function solLabel(lamports: bigint): string {
  return trimZeros(sol(lamports, 9));
}

// "$741" for whole dollars, "$741.50" otherwise.
export function valueLabel(microUsd: bigint): string {
  return usd(microUsd).replace(/\.00$/, "");
}

function shareQuery(card: ShareCard): string {
  return new URLSearchParams({
    sol: formatDecimal(card.lamports, 9),
    price: formatDecimal(card.priceMicroUsd, 6),
    value: formatDecimal(card.valueMicroUsd, 6),
  }).toString();
}

export function shareImagePath(card: ShareCard): string {
  return `/api/share/latch?${shareQuery(card)}`;
}

// The page that carries the card as its preview image, so a posted link unfurls with it.
export function sharePagePath(card: ShareCard): string {
  return `/share?${shareQuery(card)}`;
}

// Next.js hands page search params as a record; repeated keys arrive as arrays and are kept as
// repeats so parseShareCard rejects them.
export function toSearchParams(record: Record<string, string | string[] | undefined>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(record)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, item);
  }
  return params;
}

export function shareText(card: ShareCard): string {
  return `I latched ${solLabel(card.lamports)} SOL at ${usd(card.priceMicroUsd)}. ${valueLabel(card.valueMicroUsd)} held steady.`;
}

// NEXT_PUBLIC_APP_URL wins when it is a valid http(s) URL; otherwise the caller's origin is used.
export function appOrigin(fallback: string, configured = process.env.NEXT_PUBLIC_APP_URL): string {
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch {}
  }
  return new URL(fallback).origin;
}

export function xIntentUrl(text: string, url: string): string {
  return `https://x.com/intent/post?${new URLSearchParams({ text, url }).toString()}`;
}
