// The hero's two lines, laid out in a 1000 by 100 box that the SVG stretches to fill the stage.
// Values are dollars. The market line runs through every price; the latched line runs flat from the
// latch point to the right edge at the value it locked.

export const STAGE_WIDTH = 1000;
export const STAGE_HEIGHT = 100;
// Keep both lines clear of the stage's top and bottom edges.
const PAD = 14;
// Enough points for a smooth line at any width, few enough to keep the path small.
const MAX_POINTS = 240;
// The two readouts are about this far apart at least, in percent of the stage height.
export const MIN_READOUT_GAP = 26;

export interface Stage {
  // The market line before the latch point, and from it to the end.
  before: string;
  after: string;
  // The latched line, flat from the latch point to the right edge.
  held: string;
  // Where the latch point sits, as fractions of the stage width and height.
  latchX: number;
  heldY: number;
  // Where the market line ends, as a fraction of the stage height.
  endY: number;
}

function thin(values: readonly number[], latchIndex: number): { values: number[]; latchIndex: number } {
  if (values.length <= MAX_POINTS) return { values: [...values], latchIndex };
  const step = (values.length - 1) / (MAX_POINTS - 1);
  const picked: number[] = [];
  let latch = 0;
  for (let i = 0; i < MAX_POINTS; i++) {
    const index = Math.round(i * step);
    picked.push(values[index]);
    if (index <= latchIndex) latch = i;
  }
  // Keep the exact latch value, so the flat line starts on the market line.
  picked[latch] = values[latchIndex];
  return { values: picked, latchIndex: latch };
}

export function buildStage(market: readonly number[], latchIndex: number): Stage | null {
  if (market.length < 2 || latchIndex < 0 || latchIndex >= market.length - 1) return null;
  const held = market[latchIndex];
  const { values, latchIndex: latch } = thin(market, latchIndex);
  const hi = Math.max(...values);
  const lo = Math.min(...values);
  // A nearly flat week still needs some room, or every wobble would fill the stage.
  const span = Math.max(hi - lo, hi * 0.04);
  const mid = (hi + lo) / 2;
  const y = (value: number) => PAD + ((mid + span / 2 - value) / span) * (STAGE_HEIGHT - 2 * PAD);
  const x = (index: number) => (index / (values.length - 1)) * STAGE_WIDTH;
  const point = (index: number) => `${x(index).toFixed(2)} ${y(values[index]).toFixed(2)}`;
  const path = (from: number, to: number) => {
    const parts: string[] = [];
    for (let i = from; i <= to; i++) parts.push(`${i === from ? "M" : "L"}${point(i)}`);
    return parts.join(" ");
  };
  const heldY = y(held);
  return {
    before: path(0, latch),
    after: path(latch, values.length - 1),
    held: `M${x(latch).toFixed(2)} ${heldY.toFixed(2)} L${STAGE_WIDTH} ${heldY.toFixed(2)}`,
    latchX: latch / (values.length - 1),
    heldY: heldY / STAGE_HEIGHT,
    endY: y(values[values.length - 1]) / STAGE_HEIGHT,
  };
}

// Vertical positions for the two readouts, in percent, each as close to its line's end as it can sit
// while keeping at least MIN_READOUT_GAP between them and staying inside the stage.
export function readoutTops(heldY: number, endY: number): { held: number; market: number } {
  let held = heldY * 100;
  let market = endY * 100;
  const gap = Math.abs(held - market);
  if (gap < MIN_READOUT_GAP) {
    const centre = (held + market) / 2;
    const heldAbove = held <= market;
    const half = MIN_READOUT_GAP / 2;
    held = heldAbove ? centre - half : centre + half;
    market = heldAbove ? centre + half : centre - half;
  }
  const clamp = (v: number) => Math.min(Math.max(v, 12), 88);
  // Clamping can squeeze the pair at an edge; shift both so the gap survives.
  const shift = (v: number) => clamp(v) - v;
  const push = Math.abs(shift(held)) > Math.abs(shift(market)) ? shift(held) : shift(market);
  return { held: held + push, market: market + push };
}
