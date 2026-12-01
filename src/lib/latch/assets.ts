import { floorScaled } from "./units";

// Which assets Latch shows in its picker and whether each can be latched, decided from Phoenix's live
// data: an asset can be latched only when Phoenix accepts it as collateral (so the coin itself sits in
// the user's account) and lists a perp market for it. Inputs are untrusted JSON and checked here.

export type AssetStatus = "live" | "soon" | "unsupported";

export interface AssetSummary {
  symbol: string;
  name: string;
  logoUrl: string | null;
  // Null when Phoenix's stats did not load in time.
  priceMicroUsd: bigint | null;
  change24hBps: number | null;
  // Today's funding rate as a yearly percent: what a latch earns at today's rate (negative: it costs).
  annualRatePercent: number | null;
  status: AssetStatus;
  // The token Phoenix holds as collateral, for example cbBTC for BTC.
  collateralSymbol: string | null;
}

// Assets Latch can latch end to end today.
export const LATCH_READY = new Set(["SOL"]);
// Popular markets shown even though Phoenix does not take them as collateral, so the picker explains why.
export const ALSO_SHOWN = ["XRP", "JUP"];
const ORDER = ["SOL", "BTC", "ETH", "HYPE", "XRP", "JUP"];

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

interface MarketInfo {
  symbol: string;
  assetId: number;
  name: string;
  logoUrl: string | null;
}

export function readMarkets(json: unknown): MarketInfo[] {
  if (!Array.isArray(json)) return [];
  return json.filter(isRecord).flatMap((market) => {
    const { symbol, assetId, marketStatus, metadata } = market;
    if (typeof symbol !== "string" || !/^[A-Za-z0-9]{1,16}$/.test(symbol) || typeof assetId !== "number" || marketStatus !== "active") return [];
    const meta = isRecord(metadata) ? metadata : {};
    const logo = typeof meta.logoUri === "string" && /^https:\/\/phoenixcdn\.trade\/[\w./-]+$/.test(meta.logoUri) ? meta.logoUri : null;
    const name = typeof meta.name === "string" && meta.name.length <= 40 ? meta.name : symbol;
    return [{ symbol, assetId, name, logoUrl: logo }];
  });
}

export interface CollateralInfo {
  symbol: string;
  perpAssetIndex: number;
}

// Active spot collaterals, from the SDK's collateral().getAssets() answer.
export function readCollaterals(json: unknown): CollateralInfo[] {
  if (!isRecord(json) || !Array.isArray(json.assets)) return [];
  return json.assets.filter(isRecord).flatMap((asset) => {
    const spot = asset.spot;
    if (typeof asset.symbol !== "string" || !isRecord(spot) || spot.isActive !== true || typeof spot.perpAssetIndex !== "number") return [];
    return [{ symbol: asset.symbol, perpAssetIndex: spot.perpAssetIndex }];
  });
}

export interface StatsInfo {
  priceMicroUsd: bigint;
  change24hBps: number | null;
  annualRatePercent: number | null;
}

// One market's latest stats: mark_price, prev_day_mark_price and annualized_funding_rate (a percent).
export function readStats(json: unknown): StatsInfo | null {
  if (!isRecord(json)) return null;
  const { mark_price: mark, prev_day_mark_price: prev, annualized_funding_rate: annual } = json;
  if (typeof mark !== "number" || !Number.isFinite(mark) || mark <= 0) return null;
  const change = typeof prev === "number" && Number.isFinite(prev) && prev > 0 ? Math.round(((mark - prev) / prev) * 10_000) : null;
  const rate = typeof annual === "number" && Number.isFinite(annual) && Math.abs(annual) < 10_000 ? Math.round(annual * 10) / 10 : null;
  return { priceMicroUsd: floorScaled(mark, 6), change24hBps: change, annualRatePercent: rate };
}

// The symbols to ask stats for: every market Phoenix takes collateral for, plus the extra popular ones.
export function pickerSymbols(markets: readonly MarketInfo[], collaterals: readonly CollateralInfo[]): string[] {
  const backed = markets.filter((market) => collaterals.some((c) => c.perpAssetIndex === market.assetId)).map((m) => m.symbol);
  const extra = ALSO_SHOWN.filter((symbol) => markets.some((m) => m.symbol === symbol));
  const symbols = [...new Set([...backed, ...extra])];
  const rank = (symbol: string) => (ORDER.includes(symbol) ? ORDER.indexOf(symbol) : ORDER.length);
  return symbols.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

export function buildAssetList(
  markets: readonly MarketInfo[],
  collaterals: readonly CollateralInfo[],
  stats: ReadonlyMap<string, StatsInfo>,
): AssetSummary[] {
  return pickerSymbols(markets, collaterals).map((symbol) => {
    const market = markets.find((m) => m.symbol === symbol)!;
    // An asset whose price did not load still shows, so the picker never loses SOL to a slow answer.
    const stat = stats.get(symbol) ?? { priceMicroUsd: null, change24hBps: null, annualRatePercent: null };
    const collateral = collaterals.find((c) => c.perpAssetIndex === market.assetId) ?? null;
    const status: AssetStatus = !collateral ? "unsupported" : LATCH_READY.has(symbol) ? "live" : "soon";
    return { symbol, name: market.name, logoUrl: market.logoUrl, ...stat, status, collateralSymbol: collateral?.symbol ?? null };
  });
}
