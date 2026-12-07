import { yearlyPercent } from "@/lib/latch/guard";
import { backpackYearly, jupiterLendSolSupply, jupiterPerpsYearly, kaminoSolSupply, pacificaYearly, type VenueRow } from "@/lib/latch/venues";
import { recentRates } from "@/server/shield/guard-service";

// Live "where SOL earns" rows from public, keyless endpoints, cached five minutes. A venue that does
// not answer shows as unavailable instead of failing the whole card.

const TTL_MS = 5 * 60_000;
const KAMINO_MARKET = "7u3HeHxYDLhnCoErrtycNokbQYbWGzLs6JSDqGAv5PfF";
const KAMINO_SOL_RESERVE = "d4A2prbA2whesmvHaL88BH6Ewn5N4bTSU2Ze8P6Bc4Q";
const WSOL = "So11111111111111111111111111111111111111112";

let cached: { at: number; value: Promise<{ latched: VenueRow[]; free: VenueRow[] }> } | null = null;

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(5_000), headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

async function safe(work: () => Promise<number | null>): Promise<number | null> {
  try {
    return await work();
  } catch {
    return null;
  }
}

async function load() {
  const [phoenix, pacifica, backpack, jupiter, kamino, jupLend] = await Promise.all([
    safe(async () => {
      const rates = await recentRates(24);
      if (rates.length === 0) return null;
      return Math.round((rates.reduce((s, r) => s + yearlyPercent(r.percentPerHour), 0) / rates.length) * 10) / 10;
    }),
    safe(async () => pacificaYearly(await getJson("https://api.pacifica.fi/api/v1/info"))),
    safe(async () => backpackYearly(await getJson("https://api.backpack.exchange/api/v1/fundingRates?symbol=SOL_USDC_PERP&limit=24"))),
    safe(async () => jupiterPerpsYearly(await getJson(`https://perps-api.jup.ag/v1/pool-info?mint=${WSOL}`))),
    safe(async () => kaminoSolSupply(await getJson(`https://api.kamino.finance/kamino-market/${KAMINO_MARKET}/reserves/metrics`), KAMINO_SOL_RESERVE)),
    safe(async () => jupiterLendSolSupply(await getJson("https://lite-api.jup.ag/lend/v1/earn/tokens"), WSOL)),
  ]);
  return {
    latched: [
      { id: "phoenix", name: "Phoenix", yearlyPercent: phoenix, note: "Used by Latch. Last 24 hours.", used: true },
      { id: "pacifica", name: "Pacifica", yearlyPercent: pacifica, note: "Next on the list.", used: false },
      { id: "backpack", name: "Backpack", yearlyPercent: backpack, note: "An exchange account with ID checks. Last 24 hours.", used: false },
      { id: "jupiter", name: "Jupiter Perps", yearlyPercent: jupiter, note: "Always a cost there: a borrow fee.", used: false },
    ],
    free: [
      { id: "kamino", name: "Kamino", yearlyPercent: kamino, note: "Lending free SOL.", used: false },
      { id: "juplend", name: "Jupiter Lend", yearlyPercent: jupLend, note: "Lending free SOL.", used: false },
    ],
  };
}

export function venueRates() {
  if (!cached || Date.now() - cached.at > TTL_MS) {
    const value = load();
    cached = { at: Date.now(), value };
    value.catch(() => {
      cached = null;
    });
  }
  return cached.value;
}
