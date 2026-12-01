"use client";

import { useCallback, useSyncExternalStore } from "react";

export type AmountUnit = "sol" | "usd";

export const UNIT_KEY = "latch:unit";
const UNIT_EVENT = "latch:unit-change";
const DEFAULT_UNIT: AmountUnit = "sol";

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "setItem">;

// Storage can be missing or throw (private windows, blocked site data), so every read falls back.
export function readUnit(storage: ReadableStorage | null | undefined): AmountUnit {
  try {
    const value = storage?.getItem(UNIT_KEY);
    return value === "usd" || value === "sol" ? value : DEFAULT_UNIT;
  } catch {
    return DEFAULT_UNIT;
  }
}

// True when the choice was saved. A failed save still changes the unit for this page view.
export function writeUnit(storage: WritableStorage | null | undefined, unit: AmountUnit): boolean {
  try {
    if (!storage) return false;
    storage.setItem(UNIT_KEY, unit);
    return true;
  } catch {
    return false;
  }
}

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// Kept in memory only when storage refuses the choice, so it still holds for this visit. After a
// successful save storage is the truth, so a tab that missed change events never restores a stale unit.
let sessionUnit: AmountUnit | null = null;

// Saves the unit and returns what to keep in memory: nothing when saved, the unit when not.
export function saveUnit(storage: WritableStorage | null | undefined, unit: AmountUnit): AmountUnit | null {
  return writeUnit(storage, unit) ? null : unit;
}

// Another tab changed the unit, or cleared all site data (a clear event has a null key).
export function affectsUnit(key: string | null): boolean {
  return key === null || key === UNIT_KEY;
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (!affectsUnit(event.key)) return;
    sessionUnit = null;
    onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(UNIT_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(UNIT_EVENT, onChange);
  };
}

function snapshot(): AmountUnit {
  return sessionUnit ?? readUnit(browserStorage());
}

function serverSnapshot(): AmountUnit {
  return DEFAULT_UNIT;
}

// The unit amounts are shown in by default, shared by every component and every open tab.
export function usePreferredUnit(): [AmountUnit, (unit: AmountUnit) => void] {
  const unit = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const setUnit = useCallback((next: AmountUnit) => {
    sessionUnit = saveUnit(browserStorage(), next);
    window.dispatchEvent(new Event(UNIT_EVENT));
  }, []);
  return [unit, setUnit];
}
