"use client";

import { useEffect, useState } from "react";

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
    <section aria-labelledby="venues-title" className="rounded-[24px] bg-paper p-5 shadow-card sm:rounded-[28px] sm:p-[26px]">
      <h3 id="venues-title" className="font-display text-[22px] leading-tight font-medium tracking-[-0.02em]">
        Where SOL earns
      </h3>
      <p className="mt-2 text-sm leading-relaxed text-muted">What latched SOL earns or costs a year on each place, right now. Latch uses Phoenix today; more places are next.</p>
      <ul className="mt-4 divide-y divide-line">
        {venues.latched.map((row) => (
          <li key={row.id} className="flex items-baseline justify-between gap-4 py-2.5">
            <div>
              <p className="text-[15px] font-medium">
                {row.name}
                {row.used && <span className="ml-2 rounded-full bg-mint px-2 py-0.5 text-[11px] font-medium text-mint-ink">Latch</span>}
              </p>
              <p className="text-xs text-muted">{row.note}</p>
            </div>
            <Rate value={row.yearlyPercent} />
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[13px] font-medium text-muted">Free SOL, when you are not latched</p>
      <ul className="mt-1 divide-y divide-line">
        {venues.free.map((row) => (
          <li key={row.id} className="flex items-baseline justify-between gap-4 py-2">
            <p className="text-sm">{row.name}</p>
            <Rate value={row.yearlyPercent} />
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">Rates change every hour and can turn negative. Information, not advice.</p>
    </section>
  );
}
