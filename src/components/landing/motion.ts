"use client";

import { useEffect, useState, type RefObject } from "react";

export function prefersLessMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Reveals each .reveal block as it scrolls in, and gives the top bar its hairline once the page moves.
export function LandingEffects() {
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("in");
          observer.unobserve(entry.target);
        }),
      { threshold: 0.15 },
    );
    document.querySelectorAll(".lnd .reveal").forEach((element) => observer.observe(element));
    const nav = document.getElementById("nav");
    const onScroll = () => nav?.classList.toggle("scrolled", window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  return null;
}

// True once the element has been at least 15% on screen.
export function useSeen(ref: RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return seen;
}

// Calls `tick` every `ms` while the tab is visible, unless the visitor asked for less motion.
export function useEvery(ms: number, tick: () => void) {
  useEffect(() => {
    if (prefersLessMotion()) return;
    const timer = setInterval(() => {
      if (!document.hidden) tick();
    }, ms);
    return () => clearInterval(timer);
  }, [ms, tick]);
}
