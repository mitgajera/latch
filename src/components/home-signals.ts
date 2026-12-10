"use client";

import { useEffect, useState } from "react";
import { useWallet } from "./wallet";
import { dropChance, fetchGauge, type DropChance, type GaugeJson } from "@/lib/client/gauge";

const REFRESH_MS = 60_000;

// Whether autopilot is on for the signed-in wallet. Read only; null until known or when signed out.
export function useAutopilotActive(): boolean | null {
  const wallet = useWallet();
  const [state, setState] = useState<{ address: string; active: boolean } | null>(null);
  const address = wallet.address;
  const accessToken = wallet.accessToken;
  useEffect(() => {
    if (!address) return;
    let alive = true;
    const load = async () => {
      const token = await accessToken();
      if (!token || !alive) return;
      const response = await fetch("/api/autopilot", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ authority: address }),
      });
      if (!response.ok) return;
      const data = (await response.json()) as { active?: boolean };
      if (alive) setState({ address, active: data.active === true });
    };
    load().catch(() => {});
    const timer = setInterval(() => load().catch(() => {}), REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [address, accessToken]);
  return address && state?.address === address ? state.active : null;
}

// When the wallet's latest latch landed, in ms, read from its on-chain activity. Null until known.
export function useLatchedSince(address: string | null, latched: boolean): number | null {
  const [state, setState] = useState<{ key: string; at: number | null } | null>(null);
  const key = address && latched ? address : null;
  useEffect(() => {
    if (!key) return;
    let alive = true;
    fetch("/api/activity", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ authority: key }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((page: { entries?: { kind: string; time: number | null; ok?: boolean }[] } | null) => {
        const latch = page?.entries?.find((entry) => entry.kind === "latch" && entry.ok !== false && entry.time !== null);
        if (alive) setState({ key, at: latch?.time ? latch.time * 1000 : null });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);
  return key && state?.key === key ? state.at : null;
}

// The chance SOL closes more than `dropShare` below today's price, from the first live market ladder
// (Kalshi, then Polymarket) that quotes that low.
export function useDropChance(priceMicroUsd: string | null, dropShare = 0.1): DropChance | null {
  // The gauge and when it was read, so a ladder that has closed since drops out.
  const [read, setRead] = useState<{ gauge: GaugeJson; at: number } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      fetchGauge(controller.signal).then((gauge) => {
        if (!controller.signal.aborted) setRead({ gauge, at: Date.now() });
      });
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);
  if (!read || !priceMicroUsd || !/^[1-9]\d{0,15}$/.test(priceMicroUsd)) return null;
  return dropChance(read.gauge, BigInt(priceMicroUsd), dropShare, read.at);
}

const SHIELD_ACTIVE = new Set(["scheduled", "locking", "locked", "unlocking"]);

// The times of the moments an Event Shield is set for, for the signed-in wallet. Read only; null
// until known or when signed out.
export function useShieldedMoments(): Set<number> | null {
  const wallet = useWallet();
  const [state, setState] = useState<{ address: string; at: Set<number> } | null>(null);
  const address = wallet.address;
  const accessToken = wallet.accessToken;
  useEffect(() => {
    if (!address) return;
    let alive = true;
    const load = async () => {
      const token = await accessToken();
      if (!token || !alive) return;
      const response = await fetch("/api/shield", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ authority: address }),
      });
      if (!response.ok) return;
      const data = (await response.json()) as { shields?: { eventAt: number; status: string }[] };
      const at = new Set((data.shields ?? []).filter((s) => SHIELD_ACTIVE.has(s.status)).map((s) => s.eventAt));
      if (alive) setState({ address, at });
    };
    load().catch(() => {});
    const timer = setInterval(() => load().catch(() => {}), REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [address, accessToken]);
  return address && state?.address === address ? state.at : null;
}
