// The Latch monogram as plain SVG for next/og, matching src/components/logo.tsx.
export function OgMark({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <rect x="6" y="3" width="5.2" height="24" rx="2.6" fill={color} />
      <rect x="6" y="21.8" width="17" height="5.2" rx="2.6" fill={color} />
      <path d="M21.5 12.5h3.2a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3h-3.2" fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export const OG_COLORS = {
  forest: "#0f3d30",
  mint: "#cdeedd",
  forestSoft: "#b9dccb",
  ink: "#0b0b0a",
  paper: "#ffffff",
  card: "#f4f4f0",
  canvas: "#ecebe6",
  line: "#e6e5df",
  muted: "#5f5e57",
  market: "#8f8e86",
  mintInk: "#0b3226",
  live: "#23a36d",
  riskInk: "#a8321f",
} as const;
