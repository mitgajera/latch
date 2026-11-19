"use client";

import { useEffect, useState } from "react";
import { GlobeIcon } from "./icons";
import { api } from "@/lib/client/api";

const NAMES: Record<string, string> = { US: "the United States", CA: "Canada", GB: "the United Kingdom" };

export function RegionNotice() {
  const [country, setCountry] = useState<string | null>(null);

  useEffect(() => {
    api
      .region()
      .then((region) => setCountry(region.restricted ? region.country : null))
      .catch(() => setCountry(null));
  }, []);

  if (!country) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-2.5 bg-amber px-6 py-2.5 text-sm text-amber-ink">
      <GlobeIcon className="size-4" />
      Latch runs on Phoenix, which does not offer trading to people in {NAMES[country] ?? country}. You can look around, but you cannot latch from here.
    </div>
  );
}
