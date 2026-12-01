"use client";

import { useEffect, useState } from "react";
import { fetchAssets, type AssetJson } from "@/lib/client/assets";
import { changeDirection, formatChange } from "@/lib/client/change";
import { usd } from "@/lib/client/format";

const ASSETS_REFRESH_MS = 60_000;

export function useAssets(): AssetJson[] {
  const [assets, setAssets] = useState<AssetJson[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => fetchAssets(controller.signal).then((next) => !controller.signal.aborted && next.length > 0 && setAssets(next));
    load();
    const timer = setInterval(load, ASSETS_REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);
  return assets;
}

function price(asset: AssetJson): string {
  if (asset.priceMicroUsd === null) return "Unavailable";
  // Cents below $1,000, so a $0.24 token does not read as $0 and BTC stays short.
  return usd(asset.priceMicroUsd, { cents: BigInt(asset.priceMicroUsd) < 1_000_000_000n });
}

function Logo({ asset, size = "size-6" }: { asset: AssetJson; size?: string }) {
  return asset.logoUrl ? (
    // Phoenix's own logo files; plain img keeps them out of the image optimiser.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={asset.logoUrl} alt="" className={`${size} flex-none rounded-full bg-card`} />
  ) : (
    <span className={`${size} flex flex-none items-center justify-center rounded-full bg-card text-[10px] font-semibold text-ink-2`} aria-hidden="true">
      {asset.symbol.slice(0, 1)}
    </span>
  );
}

const STATUS_WORDS: Record<AssetJson["status"], string> = { live: "Ready", soon: "Coming next", unsupported: "Not yet" };

// A row of assets to choose what to latch. Only the selected one is pressed; the rest explain themselves.
export function AssetPicker({ assets, selected, onSelect }: { assets: AssetJson[]; selected: string; onSelect: (symbol: string) => void }) {
  if (assets.length < 2) return null;
  return (
    <div className="mb-3">
      <p id="asset-picker-label" className="mb-2 text-[13px] text-muted">
        What would you like to latch?
      </p>
      <div role="group" aria-labelledby="asset-picker-label" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:flex-wrap lg:overflow-visible">
        {assets.map((asset) => {
          const pressed = asset.symbol === selected;
          return (
            <button
              key={asset.symbol}
              type="button"
              aria-pressed={pressed}
              onClick={() => onSelect(asset.symbol)}
              className={`flex h-10 flex-none items-center gap-2 rounded-full pr-3.5 pl-1.5 text-sm font-medium transition-[background-color,box-shadow,transform] duration-150 ease-out active:scale-[.97] motion-reduce:transition-none ${
                pressed ? "bg-paper text-ink shadow-pill" : "bg-card text-ink-2 hover:bg-line"
              }`}
            >
              <Logo asset={asset} size="size-7" />
              {asset.symbol}
              {asset.status !== "live" && <span className="sr-only">, {STATUS_WORDS[asset.status].toLowerCase()}</span>}
              {asset.status === "live" && <span className="size-1.5 rounded-full bg-live" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[16px] bg-card px-3.5 py-3">
      <div className="text-[13px] text-muted">{label}</div>
      <div className="tabular mt-0.5 font-display text-xl font-medium tracking-tight">{children}</div>
    </div>
  );
}

// Shown in place of the latch card for an asset Latch cannot latch yet: its live numbers and why.
export function AssetPreview({ asset, onBack }: { asset: AssetJson; onBack: () => void }) {
  const direction = asset.change24hBps === null ? "flat" : changeDirection(asset.change24hBps);
  const rate = asset.annualRatePercent;
  return (
    <aside aria-labelledby="asset-preview-title" className="rounded-[24px] bg-paper p-5 shadow-card sm:rounded-[28px] sm:p-[26px]">
      <div className="flex items-center gap-3">
        <Logo asset={asset} size="size-10" />
        <div className="min-w-0 flex-1">
          <h2 id="asset-preview-title" className="font-display text-[22px] leading-tight font-medium tracking-[-0.03em]">
            {asset.name}
          </h2>
          <p className="text-[13px] text-muted">{asset.symbol}, live from Phoenix</p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${asset.status === "soon" ? "bg-sky text-sky-ink" : "bg-card text-muted"}`}>
          {STATUS_WORDS[asset.status]}
        </span>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2.5">
        <Stat label="Price">{price(asset)}</Stat>
        <Stat label="24 hours">
          <span className={direction === "up" ? "text-forest" : direction === "down" ? "text-amber-ink" : ""}>
            {asset.change24hBps === null ? "n/a" : formatChange(asset.change24hBps)}
          </span>
        </Stat>
      </div>

      {rate !== null && asset.status === "soon" && (
        <p className="mt-3 rounded-[16px] bg-card px-3.5 py-3 text-sm leading-relaxed text-ink-2">
          {rate > 0
            ? `A latch on ${asset.symbol} would earn about ${rate}% a year at today's rate. It changes hourly and can turn negative.`
            : rate < 0
              ? `A latch on ${asset.symbol} would cost about ${Math.abs(rate)}% a year at today's rate. It changes hourly.`
              : `A latch on ${asset.symbol} would earn about nothing at today's rate. It changes hourly.`}
        </p>
      )}

      <p className="mt-4 text-sm leading-relaxed text-muted">
        {asset.status === "soon"
          ? `Phoenix accepts ${asset.collateralSymbol ?? asset.symbol} as collateral, so ${asset.symbol} can be latched the same way as SOL: your ${asset.collateralSymbol ?? asset.symbol} stays in your own account and its dollar value holds. Latch is adding it next.`
          : `Phoenix does not accept ${asset.symbol} as collateral yet, so it cannot be latched: the coin itself has to sit in your account. Latch will add it if Phoenix does.`}
      </p>

      <button
        type="button"
        onClick={onBack}
        className="mt-5 h-12 w-full rounded-full bg-ink text-[15px] font-medium text-paper transition-[background-color,transform] duration-200 ease-out hover:bg-ink-hover active:scale-[.98] motion-reduce:transition-none"
      >
        Latch SOL instead
      </button>
    </aside>
  );
}
