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
    <div role="status" className="flex items-start gap-2.5 bg-amber px-5 py-2.5 text-sm text-amber-ink lg:items-center lg:justify-center lg:px-6">
      <GlobeIcon className="mt-0.5 size-4 flex-none lg:mt-0" />
      Latch runs on Phoenix, which is not available in {NAMES[country] ?? country}. You can look around, but you cannot latch from here.
    </div>
  );
}
