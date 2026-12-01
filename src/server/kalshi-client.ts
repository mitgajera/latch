import { KALSHI_API } from "@/lib/events/kalshi";

const FETCH_TIMEOUT_MS = 4_000;

// One read of Kalshi's public trade API (no key), bounded so a slow answer only hides that piece.
export async function kalshi(path: string, params: Record<string, string>): Promise<unknown> {
  const url = `${KALSHI_API}${path}?${new URLSearchParams(params)}`;
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Kalshi ${path} answered ${response.status}`);
  return response.json();
}
