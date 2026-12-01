import {
  buildAssetList,
  pickerSymbols,
  readCollaterals,
  readMarkets,
  readStats,
  type AssetSummary,
  type StatsInfo,
} from "@/lib/latch/assets";
import { phoenixContext } from "./latch-service";

// The asset picker's data, all live from Phoenix: its market list (names, logos), its collateral list
// (what can be latched) and each market's latest stats (price, day's move, yearly rate).

const ASSETS_TTL_MS = 30_000;
const FETCH_TIMEOUT_MS = 5_000;
const MARKETS_URL = "https://perp-api.phoenix.trade/exchange/markets";

let cached: { assets: AssetSummary[]; at: number } | null = null;
let loading: Promise<AssetSummary[]> | null = null;

function bounded<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Phoenix took too long")), FETCH_TIMEOUT_MS);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

async function loadAssets(): Promise<{ assets: AssetSummary[]; complete: boolean }> {
  const { ctx } = phoenixContext();
  const [marketsJson, collateralJson] = await Promise.all([
    fetch(MARKETS_URL, { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }).then((response) => {
      if (!response.ok) throw new Error(`Phoenix markets answered ${response.status}`);
      return response.json() as Promise<unknown>;
    }),
    bounded(ctx.phoenix.api.collateral().getAssets() as Promise<unknown>),
  ]);
  const markets = readMarkets(marketsJson);
  const collaterals = readCollaterals(collateralJson);
  // A reply that parses to nothing would mark every asset unsupported, so it fails instead of being kept.
  if (!markets.length || !collaterals.length) throw new Error("Phoenix sent no usable market or collateral list");
  const symbols = pickerSymbols(markets);
  const results = await Promise.allSettled(symbols.map((symbol) => bounded(ctx.phoenix.api.markets().getLatestMarketStats(symbol) as Promise<unknown>)));
  const stats = new Map<string, StatsInfo>();
  const failed: string[] = [];
  results.forEach((result, index) => {
    const stat = result.status === "fulfilled" ? readStats(result.value) : null;
    if (stat) stats.set(symbols[index], stat);
    else failed.push(`${symbols[index]}: ${result.status === "rejected" ? String(result.reason) : "unreadable stats"}`);
  });
  if (failed.length) console.warn(`Assets: ${failed.length} price(s) did not load`, failed);
  return { assets: buildAssetList(markets, collaterals, stats), complete: failed.length === 0 };
}

export async function assetList(): Promise<AssetSummary[]> {
  if (cached && Date.now() - cached.at <= ASSETS_TTL_MS) return cached.assets;
  if (!loading) {
    loading = loadAssets()
      .then(({ assets, complete }) => {
        // A partial list is served but not kept, so the next request tries the missing prices again.
        cached = complete ? { assets, at: Date.now() } : null;
        return assets;
      })
      .finally(() => {
        loading = null;
      });
  }
  return loading;
}
