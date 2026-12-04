// Staking figures for the screen. All amounts are bigint lamports or JitoSOL atoms (9 decimals each).

export interface PoolRate {
  totalLamports: bigint;
  poolTokenSupply: bigint;
}

// What an unstake may give back below the pool's own value: the market gap and slippage the server
// allows (1% and 0.5%), so asking for this much more always covers the SOL needed.
const UNSTAKE_ALLOWANCE_BPS = 150n;
// Extra SOL kept for the unstake's own fees, on top of what the latch itself needs.
export const UNSTAKE_FEE_MARGIN_LAMPORTS = 2_000_000n;

export function jitoToLamports(atoms: bigint, rate: PoolRate): bigint {
  return (atoms * rate.totalLamports) / rate.poolTokenSupply;
}

export function lamportsToJito(lamports: bigint, rate: PoolRate): bigint {
  return (lamports * rate.poolTokenSupply) / rate.totalLamports;
}

// "about 5% a year", from Jito's yearly rate as a fraction. Rounded to a whole percent under 10%, and
// "about 5%" when the rate could not be read.
export function yearlyRateText(rate: number | null): string {
  const percent = rate === null ? 5 : Math.max(1, Math.round(rate * 100));
  return `about ${percent}% a year`;
}

// The JitoSOL atoms to unstake so the wallet ends with at least `shortLamports` more SOL than now, even
// at the worst price the server accepts. Null when everything staked would not be enough. Never more
// than the user holds.
export function unstakeAtomsFor(shortLamports: bigint, jitoAtoms: bigint, rate: PoolRate): bigint | null {
  if (shortLamports <= 0n) return 0n;
  const needed = shortLamports + UNSTAKE_FEE_MARGIN_LAMPORTS;
  const atLeast = (needed * 10_000n) / (10_000n - UNSTAKE_ALLOWANCE_BPS) + 1n;
  const atoms = (atLeast * rate.poolTokenSupply + rate.totalLamports - 1n) / rate.totalLamports;
  if (atoms <= jitoAtoms) return atoms;
  // Everything staked, if that still covers it at the worst price.
  const worstAll = (jitoToLamports(jitoAtoms, rate) * (10_000n - UNSTAKE_ALLOWANCE_BPS)) / 10_000n;
  return worstAll >= needed ? jitoAtoms : null;
}
