// The /api/assets answer, checked on arrival: bigints arrive as strings.

export type AssetStatus = "live" | "soon" | "unsupported";

export interface AssetJson {
  symbol: string;
  name: string;
  logoUrl: string | null;
  priceMicroUsd: string | null;
  change24hBps: number | null;
  annualRatePercent: number | null;
  status: AssetStatus;
  collateralSymbol: string | null;
}

const STATUSES = new Set<AssetStatus>(["live", "soon", "unsupported"]);

function isAsset(value: unknown): value is AssetJson {
  if (typeof value !== "object" || value === null) return false;
  const a = value as Record<string, unknown>;
  return (
    typeof a.symbol === "string" &&
    /^[A-Za-z0-9]{1,16}$/.test(a.symbol) &&
    typeof a.name === "string" &&
    a.name.length <= 40 &&
    (a.logoUrl === null || (typeof a.logoUrl === "string" && a.logoUrl.startsWith("https://phoenixcdn.trade/"))) &&
    (a.priceMicroUsd === null || (typeof a.priceMicroUsd === "string" && /^\d{1,20}$/.test(a.priceMicroUsd))) &&
    (a.change24hBps === null || (typeof a.change24hBps === "number" && Number.isFinite(a.change24hBps))) &&
    (a.annualRatePercent === null || (typeof a.annualRatePercent === "number" && Number.isFinite(a.annualRatePercent))) &&
    STATUSES.has(a.status as AssetStatus) &&
    (a.collateralSymbol === null || (typeof a.collateralSymbol === "string" && a.collateralSymbol.length <= 16))
  );
}

export function readAssets(data: unknown): AssetJson[] {
  if (typeof data !== "object" || data === null || !Array.isArray((data as { assets?: unknown }).assets)) return [];
  return ((data as { assets: unknown[] }).assets).filter(isAsset);
}

// Never throws: a failed request reads as no assets, and the page shows SOL only.
export async function fetchAssets(signal?: AbortSignal): Promise<AssetJson[]> {
  try {
    const response = await fetch("/api/assets", { signal });
    return response.ok ? readAssets(await response.json()) : [];
  } catch {
    return [];
  }
}
