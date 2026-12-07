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
  if (value === null) return <span className="text-sm text-muted">not available</span>;
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return (
    <span className={`tabular text-sm font-semibold whitespace-nowrap ${value > 0 ? "text-forest" : value < 0 ? "text-[#9a3412]" : "text-ink"}`}>
      {sign}
      {Math.abs(value).toFixed(1)}%
    </span>
  );
}

// "Where SOL earns": what a latched SOL earns or costs on each venue, a year at the current rate.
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
      <PanelHead title={<span id="venues-title">Where SOL earns</span>}>
        <span className="text-[12.5px] text-muted">a year, now</span>
      </PanelHead>
      <ul className="-mx-3">
        {venues.latched.map((row) => (
          <li
            key={row.id}
            className={`grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 rounded-[14px] px-3 py-[11px] ${
              row.used ? "bg-mint" : "[&+&]:rounded-t-none [&+&]:shadow-[0_-1px_0_var(--color-line)]"
            }`}
          >
            <VenueMark id={row.id} name={row.name} />
            <div className="min-w-0">
              <p className="text-[14.5px] font-semibold">{row.name}</p>
              <p className={`text-[12.5px] ${row.used ? "text-mint-ink" : "text-muted"}`}>{row.note}</p>
            </div>
            <Rate value={row.yearlyPercent} />
          </li>
        ))}
      </ul>
    </section>
  );
}
