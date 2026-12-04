"use client";

import { useEffect, useState } from "react";
import { fetchProof, type ProofJson } from "@/lib/client/proof";

// Matches the server's one-minute cache, so each refresh can bring something new.
const REFRESH_MS = 60_000;

export type ProofState =
  | { status: "loading" }
  | { status: "error"; message: string; retry: () => void }
  | { status: "ready"; proof: ProofJson; stale: boolean };

export function useProof(): ProofState {
  const [proof, setProof] = useState<ProofJson | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    let controller = new AbortController();
    const load = () => {
      controller.abort();
      controller = new AbortController();
      fetchProof(controller.signal)
        .then((p) => {
          if (!alive) return;
          setProof(p);
          setError(null);
        })
        .catch((e: Error) => {
          if (alive && !controller.signal.aborted) setError(e.message);
        });
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
      controller.abort();
    };
  }, [attempt]);

  // A failed refresh keeps the last good read on screen, marked as no longer live.
  if (proof) return { status: "ready", proof, stale: error !== null };
  if (error)
    return {
      status: "error",
      message: error,
      retry: () => {
        setError(null);
        setAttempt((n) => n + 1);
      },
    };
  return { status: "loading" };
}
