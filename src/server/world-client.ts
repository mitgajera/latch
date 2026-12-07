import {
  WORLD_AUTHORITY,
  WORLD_FED_SYMBOL,
  WORLD_MARKET_SIZE,
  WORLD_PROGRAM,
  decodeWorldMarket,
  worldFillPrice,
  type WorldMarket,
  type WorldQuote,
} from "@/lib/events/world";
import { serverConfig } from "./env";

// World's Fed odds, read from Solana through the app's own RPC. The whole read shares one deadline,
// so a slow answer only hides World's line.

const READ_DEADLINE_MS = 12_000;
// Fed markets are listed weeks ahead, so the list is read about once an hour; their odds every read.
const MARKETS_TTL_MS = 60 * 60_000;
// World's question-and-answer markets; up/down price markets are another type.
const QUESTION_MARKET_TYPE = 5;
const SIGNATURES_TO_SCAN = 10;
const METADATA_HOST = "https://m.world.xyz/";

const b64 = (bytes: number[] | Uint8Array) => Buffer.from(bytes).toString("base64");

async function rpc<T>(rpcUrl: string, signal: AbortSignal, method: string, params: unknown[]): Promise<T> {
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error(`World ${method} answered ${response.status}`);
  const body = (await response.json()) as { result?: T; error?: { message?: string } };
  if (body.error) throw new Error(`World ${method}: ${body.error.message ?? "failed"}`);
  return body.result as T;
}

type Read = <T>(method: string, params: unknown[]) => Promise<T>;

// World's own open question markets.
async function openMarkets(read: Read): Promise<WorldMarket[]> {
  const rows = await read<{ pubkey: string; account: { data: [string, string] } }[]>("getProgramAccounts", [
    WORLD_PROGRAM,
    {
      encoding: "base64",
      filters: [
        // RPCs allow four filters; the decoder checks the account kind itself.
        { dataSize: WORLD_MARKET_SIZE },
        { memcmp: { offset: 8, bytes: WORLD_AUTHORITY } },
        { memcmp: { offset: 176, bytes: b64(new Uint8Array(8)), encoding: "base64" } },
        { memcmp: { offset: 224, bytes: b64([QUESTION_MARKET_TYPE, 0]), encoding: "base64" } },
      ],
    },
  ]);
  return (Array.isArray(rows) ? rows : []).flatMap((row) => {
    const market = decodeWorldMarket(row.pubkey, Buffer.from(row.account.data[0], "base64"));
    return market && market.authority === WORLD_AUTHORITY && !market.resolved && market.type === QUESTION_MARKET_TYPE ? [market] : [];
  });
}

interface Named extends WorldMarket {
  name: string;
  uri: string;
}

// The Fed decision markets among them, named from the token metadata on each YES mint.
async function fedMarkets(read: Read, markets: WorldMarket[]): Promise<Named[]> {
  const batches: WorldMarket[][] = [];
  for (let i = 0; i < markets.length; i += 100) batches.push(markets.slice(i, i + 100));
  const named = await Promise.all(
    batches.map(async (batch) => {
      const result = await read<{ value: unknown[] }>("getMultipleAccounts", [batch.map((m) => m.yesMint), { encoding: "jsonParsed" }]);
      return batch.flatMap((market, i): Named[] => {
        const info = (result?.value?.[i] as { data?: { parsed?: { info?: { extensions?: unknown[] } } } } | null)?.data?.parsed?.info;
        const meta = (info?.extensions ?? []).find((e) => (e as { extension?: string })?.extension === "tokenMetadata") as
          | { state?: { name?: unknown; symbol?: unknown; uri?: unknown } }
          | undefined;
        const { name, symbol, uri } = meta?.state ?? {};
        if (typeof symbol !== "string" || !WORLD_FED_SYMBOL.test(symbol) || typeof name !== "string" || typeof uri !== "string") return [];
        return uri.startsWith(METADATA_HOST) ? [{ ...market, name, uri }] : [];
      });
    }),
  );
  return named.flat();
}

async function question(uri: string, signal: AbortSignal): Promise<string | null> {
  const response = await fetch(uri, { headers: { accept: "application/json" }, cache: "no-store", signal });
  if (!response.ok) return null;
  const description = ((await response.json()) as { description?: unknown })?.description;
  return typeof description === "string" ? description.slice(0, 500) : null;
}

// The most recent filled trade of a market, looking back over its latest transactions.
async function lastFill(read: Read, market: WorldMarket): Promise<{ yes: number; tradedAt: number } | null> {
  const signatures = await read<{ signature: string; err: unknown; blockTime: number | null }[]>("getSignaturesForAddress", [
    market.yesMint,
    { limit: SIGNATURES_TO_SCAN },
  ]);
  for (const s of Array.isArray(signatures) ? signatures : []) {
    if (s.err || !s.blockTime) continue;
    const tx = await read<{ meta?: unknown } | null>("getTransaction", [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1 }]);
    const yes = tx ? worldFillPrice(tx.meta, market.yesMint, market.noMint) : null;
    if (yes !== null) return { yes, tradedAt: s.blockTime * 1000 };
  }
  return null;
}

let listed: { markets: Promise<Named[]>; at: number } | null = null;

function cachedFedMarkets(read: Read): Promise<Named[]> {
  if (listed && Date.now() - listed.at < MARKETS_TTL_MS) return listed.markets;
  const markets = openMarkets(read).then((open) => fedMarkets(read, open));
  const entry = { markets, at: Date.now() };
  listed = entry;
  markets.catch(() => {
    if (listed === entry) listed = null;
  });
  return markets;
}

async function readQuotes(signal: AbortSignal): Promise<WorldQuote[]> {
  const { rpcUrl } = serverConfig();
  const read: Read = (method, params) => rpc(rpcUrl, signal, method, params);
  const fed = await cachedFedMarkets(read);
  // One market at a time keeps under the RPC's rate limit; one that fails leaves the others standing.
  const quotes: WorldQuote[] = [];
  for (const market of fed) {
    if (signal.aborted) break;
    try {
      const [text, fill] = await Promise.all([question(market.uri, signal), lastFill(read, market)]);
      if (text && fill) quotes.push({ name: market.name, question: text, ...fill });
    } catch {
      // This market's odds stay out.
    }
  }
  return quotes;
}

// The last traded odds of each of World's open Fed decision markets. Settles by the deadline even if
// a request ignores its abort signal.
export async function worldFedQuotes(): Promise<WorldQuote[]> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("World odds took too long"));
    }, READ_DEADLINE_MS);
  });
  try {
    return await Promise.race([readQuotes(controller.signal), late]);
  } finally {
    clearTimeout(timer);
  }
}
