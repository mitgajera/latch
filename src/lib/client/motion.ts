"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

// Data transitions: long enough to follow, short enough that the next input never waits on it.
export const TWEEN_MS = 260;

// Solves x(t) = progress for a CSS cubic-bezier and returns y(t), so JS-driven motion uses the same
// curve as the CSS tokens.
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (progress: number) => number {
  const sample = (a: number, b: number, t: number) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  const slope = (a: number, b: number, t: number) => 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
  return (progress) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    let t = progress;
    for (let i = 0; i < 8; i++) {
      const error = sample(x1, x2, t) - progress;
      if (Math.abs(error) < 1e-6) return sample(y1, y2, t);
      const d = slope(x1, x2, t);
      if (Math.abs(d) < 1e-6) break;
      t -= error / d;
    }
    let lo = 0;
    let hi = 1;
    t = progress;
    for (let i = 0; i < 30; i++) {
      const x = sample(x1, x2, t);
      if (Math.abs(x - progress) < 1e-6) break;
      if (x < progress) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return sample(y1, y2, t);
  };
}

// Same curve as --ease-out-expo in globals.css.
export const easeOutExpo = cubicBezier(0.16, 1, 0.3, 1);

// Stretches or squeezes a series to `length` points by linear interpolation, so a line can morph
// between ranges that have a different number of points.
export function resample(values: readonly number[], length: number): number[] {
  if (length <= 0) return [];
  if (values.length === 0) return new Array<number>(length).fill(0);
  if (values.length === 1 || length === 1) return new Array<number>(length).fill(values[values.length - 1]);
  const scale = (values.length - 1) / (length - 1);
  return Array.from({ length }, (_, i) => {
    const at = i * scale;
    const low = Math.floor(at);
    const high = Math.min(low + 1, values.length - 1);
    return values[low] + (values[high] - values[low]) * (at - low);
  });
}

function sameValues(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

const REDUCED = "(prefers-reduced-motion: reduce)";

function subscribeReduced(onChange: () => void) {
  const media = window.matchMedia(REDUCED);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReduced, () => window.matchMedia(REDUCED).matches, () => false);
}

// A series that glides to each new target. A new target mid-flight starts from where the series is,
// so dragging a slider never snaps back. With reduced motion the target shows at once.
export function useTweenedSeries(target: readonly number[], duration = TWEEN_MS): readonly number[] {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState<readonly number[]>(target);
  const shownRef = useRef<readonly number[]>(target);
  const targetRef = useRef<readonly number[]>(target);
  const frameRef = useRef(0);

  // Callers may pass a new array with the same values on every render; only a real change starts a
  // new tween, and an unchanged render must not cancel the one already running.
  useEffect(() => {
    if (sameValues(targetRef.current, target)) return;
    targetRef.current = target;
    cancelAnimationFrame(frameRef.current);
    const from = resample(shownRef.current, target.length);
    const to = [...target];
    const startedAt = performance.now();
    const step = (now: number) => {
      const progress = reduce ? 1 : Math.min((now - startedAt) / duration, 1);
      const eased = easeOutExpo(progress);
      const next = progress >= 1 ? to : from.map((value, i) => value + (to[i] - value) * eased);
      shownRef.current = next;
      setShown(next);
      if (progress < 1) frameRef.current = requestAnimationFrame(step);
    };
    frameRef.current = requestAnimationFrame(step);
  }, [target, duration, reduce]);

  useEffect(() => () => cancelAnimationFrame(frameRef.current), []);

  return reduce || shown.length !== target.length ? target : shown;
}

export function useTweenedNumber(target: number, duration = TWEEN_MS): number {
  const series = useMemo(() => [target], [target]);
  return useTweenedSeries(series, duration)[0];
}
