// A reader for World (world.xyz) prediction markets, straight from their Solana accounts with no key.
// Each World fill mints a YES and NO pair for 1 CASH, so the last fill of a market gives its odds.
// Every input is untrusted chain data: anything unexpected reads as "no odds".

import { getBase58Decoder } from "@solana/kit";
import type { MarketEvent } from "./calendar";
import { fedOutcomeWords } from "./polymarket";

export const WORLD_PROGRAM = "prediCtPZCttYMvm2W3PtxmMxLmT1dtN7riU6Cxh6tM";
// World's docs: only markets created by this authority are World's own.
export const WORLD_AUTHORITY = "DDucv2DeUsTsg1rfAcWAnUSUVpqfdHEzxX66ARB2JYVg";
export const WORLD_CASH_MINT = "CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH";
export const WORLD_MARKET_SIZE = 320;
export const WORLD_MARKET_DISCRIMINATOR = new Uint8Array([219, 190, 213, 55, 0, 227, 198, 154]);
export const WORLD_URL = "https://world.xyz/";

export interface WorldMarket {
  address: string;
  authority: string;
  yesMint: string;
  noMint: string;
  resolved: boolean;
  type: number;
}

export interface WorldOdds {
  // Words that complete "a 92% chance on ...", matching the Kalshi and Polymarket wording.
  outcome: string;
  probabilityPercent: number;
  source: "World";
  url: string;
}

const base58 = getBase58Decoder();

export function decodeWorldMarket(address: string, data: Uint8Array): WorldMarket | null {
  if (data.length !== WORLD_MARKET_SIZE || !WORLD_MARKET_DISCRIMINATOR.every((b, i) => data[i] === b)) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const key = (at: number) => base58.decode(data.subarray(at, at + 32));
  return {
    address,
    authority: key(8),
    yesMint: key(72),
    noMint: key(104),
    resolved: view.getBigUint64(176, true) !== 0n,
    type: view.getUint16(224, true),
  };
}

interface TokenBalance {
  owner?: unknown;
  mint?: unknown;
  uiTokenAmount?: { uiAmountString?: unknown };
}

function balances(list: unknown): TokenBalance[] {
  return Array.isArray(list) ? (list as TokenBalance[]) : [];
}

const inRange = (p: number) => (Number.isFinite(p) && p > 0 && p < 1 ? p : null);

// The YES price (0 to 1) a filled trade implies, from the net token changes of whoever paid or got
// CASH for one side. Null when the transaction is not a plain fill of this market.
export function worldFillPrice(meta: unknown, yesMint: string, noMint: string): number | null {
  if (typeof meta !== "object" || meta === null) return null;
  const { preTokenBalances, postTokenBalances } = meta as { preTokenBalances?: unknown; postTokenBalances?: unknown };
  const change = new Map<string, number>();
  const add = (list: unknown, sign: number) => {
    for (const b of balances(list)) {
      if (typeof b.owner !== "string" || typeof b.mint !== "string") continue;
      const amount = Number(b.uiTokenAmount?.uiAmountString ?? NaN);
      if (!Number.isFinite(amount)) continue;
      const key = `${b.owner}|${b.mint}`;
      change.set(key, (change.get(key) ?? 0) + sign * amount);
    }
  };
  add(postTokenBalances, 1);
  add(preTokenBalances, -1);

  const owners = new Set([...change.keys()].map((key) => key.split("|")[0]));
  for (const owner of owners) {
    const cash = change.get(`${owner}|${WORLD_CASH_MINT}`) ?? 0;
    const yes = change.get(`${owner}|${yesMint}`) ?? 0;
    const no = change.get(`${owner}|${noMint}`) ?? 0;
    if (yes > 0.01 && cash < 0) return inRange(-cash / yes);
    if (no > 0.01 && cash < 0) return inRange(1 + cash / no);
    if (yes < -0.01 && cash > 0) return inRange(cash / -yes);
    if (no < -0.01 && cash > 0) return inRange(1 - cash / -no);
  }
  return null;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// The UTC day a market's question names, e.g. "... unchanged on December 9, 2026?" gives 2026-12-09.
export function worldQuestionDay(question: string): string | null {
  const match = question.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4})\b/);
  if (!match) return null;
  const month = MONTHS.indexOf(match[1]) + 1;
  return `${match[3]}-${String(month).padStart(2, "0")}-${match[2].padStart(2, "0")}`;
}

// World's Fed decision markets: one per outcome, symbols such as FED-HOLD-Y or FED-D25-Y.
export const WORLD_FED_SYMBOL = /^FED-(HOLD|I25|I50|D25|D50)-Y$/;

export interface WorldQuote {
  // The token name, e.g. "No change (Yes)" or "25 bps decrease (Yes)".
  name: string;
  question: string;
  yes: number;
  tradedAt: number;
}

const DAY = 86_400_000;
// A last trade older than this says little about what traders expect now.
export const WORLD_MAX_QUOTE_AGE_MS = 7 * DAY;

// The likeliest outcome World traders give this Fed decision, when they favour one.
export function readWorldFed(quotes: WorldQuote[], event: MarketEvent, now: number): WorldOdds | null {
  if (event.kind !== "rates") return null;
  const day = new Date(event.at).toISOString().slice(0, 10);
  let best: { outcome: string; yes: number } | null = null;
  for (const quote of quotes) {
    if (worldQuestionDay(quote.question) !== day || now - quote.tradedAt > WORLD_MAX_QUOTE_AGE_MS) continue;
    const outcome = fedOutcomeWords(quote.name.replace(/\s*\(yes\)\s*$/i, ""));
    if (!outcome || inRange(quote.yes) === null || (best && quote.yes <= best.yes)) continue;
    best = { outcome, yes: quote.yes };
  }
  if (!best || best.yes < 0.5) return null;
  return {
    outcome: best.outcome,
    probabilityPercent: Math.min(99, Math.max(1, Math.round(best.yes * 100))),
    source: "World",
    url: WORLD_URL,
  };
}
