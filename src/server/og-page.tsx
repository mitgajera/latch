import type { ReactNode } from "react";
import { ImageResponse } from "next/og";
import { displayFonts } from "./og-font";
import { OG_COLORS, OgMark } from "./og-mark";

// Shared frame for the link preview images of each page (opengraph-image and twitter-image files).
export const OG_SIZE = { width: 1200, height: 630 } as const;
export const OG_CONTENT_TYPE = "image/png";

export const OG_TONES = {
  forest: { background: OG_COLORS.forest, text: OG_COLORS.paper, accent: OG_COLORS.mint, soft: OG_COLORS.forestSoft, mark: OG_COLORS.mint },
  paper: { background: OG_COLORS.paper, text: OG_COLORS.ink, accent: OG_COLORS.forest, soft: OG_COLORS.muted, mark: OG_COLORS.forest },
  canvas: { background: OG_COLORS.canvas, text: OG_COLORS.ink, accent: OG_COLORS.forest, soft: OG_COLORS.muted, mark: OG_COLORS.forest },
  mint: { background: OG_COLORS.mint, text: OG_COLORS.mintInk, accent: OG_COLORS.forest, soft: OG_COLORS.mintInk, mark: OG_COLORS.forest },
} as const;

export type OgTone = (typeof OG_TONES)[keyof typeof OG_TONES];

export function OgBrand({ tone }: { tone: OgTone }) {
  return (
    <div style={{ display: "flex", alignItems: "center", fontSize: 36, fontWeight: 600, letterSpacing: "-0.035em", color: tone.text }}>
      <OgMark size={44} color={tone.mark} />
      <span style={{ marginLeft: 10 }}>latch</span>
    </div>
  );
}

// A page image: brand at the top, a headline with an accent line and one sentence under it on the
// left, and the page's own illustration on the right.
export function OgPageLayout({
  tone,
  headline,
  accent,
  sub,
  art,
}: {
  tone: OgTone;
  headline: string;
  accent?: string;
  sub: string;
  art: ReactNode;
}) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", padding: "64px 72px", background: tone.background, color: tone.text }}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 600 }}>
        <OgBrand tone={tone} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 76, fontWeight: 600, letterSpacing: "-0.045em", lineHeight: 1.02 }}>{headline}</div>
          {accent && (
            <div style={{ fontSize: 76, fontWeight: 600, letterSpacing: "-0.045em", lineHeight: 1.02, color: tone.accent }}>{accent}</div>
          )}
          <div style={{ marginTop: 24, fontSize: 30, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.3, color: tone.soft }}>{sub}</div>
        </div>
      </div>
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "flex-end" }}>{art}</div>
    </div>
  );
}

const MARKET_POINTS = "0,80 60,62 120,92 180,44 240,70 300,30 360,98 420,124 480,84 540,108 600,52 660,22 720,66 780,112 840,140 900,94 960,118 1040,58";

// The Latch idea in one picture: the market line moves while the latched line holds flat.
export function OgLatchChart({ width, height, market, latched }: { width: number; height: number; market: string; latched: string }) {
  return (
    <svg width={width} height={height} viewBox="0 0 1040 160">
      <polyline points={MARKET_POINTS} fill="none" stroke={market} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
      <line x1="14" y1="80" x2="1026" y2="80" stroke={latched} strokeWidth="12" strokeLinecap="round" />
      <circle cx="14" cy="80" r="14" fill={latched} />
    </svg>
  );
}

// Renders a preview image with General Sans when it loads, and the built in font otherwise.
export async function ogImage(node: ReactNode): Promise<ImageResponse> {
  const fonts = await displayFonts();
  const display = fonts.length > 0 ? "General Sans" : undefined;
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", ...(display ? { fontFamily: display } : {}) }}>{node}</div>,
    { ...OG_SIZE, ...(display ? { fonts } : {}) },
  );
}
