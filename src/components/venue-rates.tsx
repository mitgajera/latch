"use client";

import { useEffect, useState } from "react";
import { PanelHead, TokenLogo, panel, type LogoName } from "./kit";

interface Row {
  id: string;
  name: string;
  yearlyPercent: number | null;
  note: string;
  used: boolean;
}

interface Venues {
  latched: Row[];
  free: Row[];
}

const VENUE_LOGOS: Partial<Record<string, LogoName>> = {
  phoenix: "phoenix",
  pacifica: "pacifica",
  backpack: "backpack",
  jupiter: "jupiter",
  juplend: "jupiter",
};

function VenueMark({ id, name }: { id: string; name: string }) {
  const logo = VENUE_LOGOS[id];
  if (logo) return <TokenLogo name={logo} size={28} />;
  return (
    <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-full bg-card text-xs font-semibold text-ink-2">
      {name[0]}
    </span>
  );
}

function Rate({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted">not available</span>;
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return (
    <span className={`tabular font-medium ${value > 0 ? "text-forest" : value < 0 ? "text-amber-ink" : "text-ink"}`}>
      {sign}
      {Math.abs(value).toFixed(1)}% a year
    </span>
  );
}

// "Where SOL earns": what a latched SOL earns or costs on each venue, and what free SOL earns when lent.
export function VenueRates() {
  const [venues, setVenues] = useState<Venues | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/venues")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: Venues | null) => alive && data && setVenues(data))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (!venues) return null;
  return (
    <section aria-labelledby="venues-title" className={`${panel} lift`}>
      <PanelHead title={<span id="venues-title">Where SOL earns</span>} />
      <p className="-mt-1.5 text-sm leading-relaxed text-muted">What latched SOL earns or costs a year on each place, right now. Latch uses Phoenix today; more places are next.</p>
      <ul className="mt-3 divide-y divide-line">
        {venues.latched.map((row) => (
          <li key={row.id} className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
            <VenueMark id={row.id} name={row.name} />
            <div className="min-w-0">
              <p className="text-[14.5px] font-semibold">
                {row.name}
                {row.used && <span className="ml-2 rounded-full bg-mint px-2 py-0.5 text-[11px] font-semibold text-mint-ink">Latch</span>}
              </p>
              <p className="text-xs text-muted">{row.note}</p>
            </div>
            <Rate value={row.yearlyPercent} />
          </li>
        ))}
      </ul>
      <p className="mt-3 border-t border-line pt-3 text-[13px] font-semibold text-muted">Free SOL, when you are not latched</p>
      <ul className="mt-1 divide-y divide-line">
        {venues.free.map((row) => (
          <li key={row.id} className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 py-2">
            <VenueMark id={row.id} name={row.name} />
            <p className="text-sm">{row.name}</p>
            <Rate value={row.yearlyPercent} />
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[12.5px] text-muted">Rates change every hour and can turn negative. Information, not advice.</p>
    </section>
  );
}
