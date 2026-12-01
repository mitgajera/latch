// SOL's move over the last day, in basis points, from hourly closes (oldest first, the latest being
// the current hour) and the live price in micro-dollars. The close 24 candles before the latest is
// the price a day ago. Null when there is not a day of history or a price is missing or unusable.
export function change24hBps(hourlyUsd: readonly number[], priceMicroUsd: string | null): number | null {
  if (!priceMicroUsd || hourlyUsd.length < 25) return null;
  const then = hourlyUsd[hourlyUsd.length - 25];
  const now = Number(priceMicroUsd) / 1e6;
  if (!(then > 0) || !(now > 0)) return null;
  return Math.round(((now - then) / then) * 10_000);
}

// The move in tenths of a percent, rounded half away from zero. Math.round sends halves up, so
// -2.5 would become -2 while 2.5 becomes 3, and a value shown signed would not match the same value
// read out unsigned. Rounding the size and putting the sign back keeps them identical.
function toTenths(bps: number): number {
  const tenths = Math.round(Math.abs(bps) / 10);
  return tenths === 0 ? 0 : Math.sign(bps) * tenths;
}

// The direction of the move as shown, to one decimal place, so colour and spoken words always
// agree with the number on screen: a move that rounds to 0.0% is flat.
export function changeDirection(bps: number): "up" | "down" | "flat" {
  const tenths = toTenths(bps);
  return tenths > 0 ? "up" : tenths < 0 ? "down" : "flat";
}

// "+1.8%" or "−2.4%" (a true minus sign), to one decimal place. A move under 0.05% reads "0.0%".
export function formatChange(bps: number): string {
  const tenths = toTenths(bps);
  if (tenths === 0) return "0.0%";
  const abs = Math.abs(tenths);
  return `${tenths > 0 ? "+" : "−"}${Math.floor(abs / 10)}.${abs % 10}%`;
}
