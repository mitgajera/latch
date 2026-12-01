"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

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

// Object.is treats NaN as equal to itself, so a stray NaN cannot look like a change on every render
// (which would restart the tween forever).
export function sameValues(a: readonly number[], b: readonly number[]): boolean {
  return a === b || (a.length === b.length && a.every((value, i) => Object.is(value, b[i])));
}

const REDUCED = "(prefers-reduced-motion: reduce)";

// One query list for the page, made on first use: every tweening figure reads it on every frame.
let reducedQuery: MediaQueryList | undefined;
function reducedMedia(): MediaQueryList {
  reducedQuery ??= window.matchMedia(REDUCED);
  return reducedQuery;
}

function subscribeReduced(onChange: () => void) {
  const media = reducedMedia();
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReduced, () => reducedMedia().matches, () => false);
}

// Blends two series. `from` is first stretched to the length of `to`, so a line can morph between
// ranges with a different number of points.
export function mixSeries(from: readonly number[], to: readonly number[], t: number): number[] {
  const start = from.length === to.length ? from : resample(from, to.length);
  return to.map((value, i) => start[i] + (value - start[i]) * t);
}

type Tween<T> = { from: T; to: T; progress: number };

// Any value that glides to each new target over `duration`. `same` decides whether a render brings a
// real change (callers often pass a new object with equal values), and `mix` blends two values.
// A new target mid-flight starts from where the value is on screen, so dragging a slider never snaps
// back. With reduced motion the target shows at once.
export function useTween<T>(
  target: T,
  same: (a: T, b: T) => boolean,
  mix: (from: T, to: T, t: number) => T,
  duration = TWEEN_MS,
): T {
  const reduce = useReducedMotion();
  const [tween, setTween] = useState<Tween<T>>({ from: target, to: target, progress: 1 });
  let current = tween;
  if (!same(tween.to, target)) {
    // Restart from the value on screen right now. Setting state while rendering is React's
    // pattern for state derived from a changed prop: the render is redone before anything paints.
    const shown = tween.progress >= 1 ? tween.to : mix(tween.from, tween.to, easeOutExpo(tween.progress));
    current = { from: shown, to: target, progress: reduce ? 1 : 0 };
    setTween(current);
  }

  const running = current.progress < 1;
  const goal = current.to;
  useEffect(() => {
    if (!running) return;
    let frame = 0;
    // With reduced motion the render below already shows the target. A tween caught mid-flight is
    // marked finished on the next frame, so turning reduced motion off later cannot replay it.
    if (reduce) {
      frame = requestAnimationFrame(() => setTween((prev) => (prev.to === goal ? { ...prev, progress: 1 } : prev)));
      return () => cancelAnimationFrame(frame);
    }
    // The clock starts now, so the first frame already moves instead of committing progress 0.
    const startedAt = performance.now();
    const step = (now: number) => {
      const progress = Math.min(Math.max((now - startedAt) / duration, 0), 1);
      setTween((prev) => (prev.to === goal ? { ...prev, progress } : prev));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [running, goal, duration, reduce]);

  if (reduce || current.progress >= 1) return current.to;
  return mix(current.from, current.to, easeOutExpo(current.progress));
}

// A series that glides to each new target, morphing across a change in length.
export function useTweenedSeries(target: readonly number[], duration = TWEEN_MS): readonly number[] {
  return useTween(target, sameValues, mixSeries, duration);
}

const sameNumber = (a: number, b: number) => Object.is(a, b) || a === b;
const mixNumber = (a: number, b: number, t: number) => a + (b - a) * t;

export function useTweenedNumber(target: number, duration = TWEEN_MS): number {
  return useTween(target, sameNumber, mixNumber, duration);
}
