import { ImageResponse } from "next/og";
import { handleError, json } from "@/server/http";
import { clientIp, enforce } from "@/server/rate-limit";
import { shareByIp } from "@/server/share-limits";
import { displayFonts } from "@/server/og-font";
import { OG_COLORS, OgMark } from "@/server/og-mark";
import { parseShareCard, solLabel, valueLabel } from "@/lib/share";
import { usd } from "@/lib/client/format";

// Keeps the big line on one line for large amounts.
function headlineSize(value: string): number {
  if (value.length <= 9) return 128;
  if (value.length <= 12) return 108;
  return 88;
}

export async function GET(request: Request) {
  const card = parseShareCard(new URL(request.url).searchParams);
  if (!card) {
    return json({ error: "sol and price must be positive amounts, and value must match them" }, 400);
  }
  try {
    enforce(shareByIp, `ip:${clientIp(request)}`);
  } catch (error) {
    return handleError(error);
  }
  const value = valueLabel(card.valueMicroUsd);
  const fonts = await displayFonts();
  const display = fonts.length > 0 ? "General Sans" : undefined;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: OG_COLORS.forest,
          color: OG_COLORS.paper,
          ...(display ? { fontFamily: display } : {}),
        }}
      >
        <OgMark size={84} color={OG_COLORS.mint} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 56, fontWeight: 500, letterSpacing: "-0.03em", color: OG_COLORS.forestSoft }}>
            {`I latched ${solLabel(card.lamports)} SOL at ${usd(card.priceMicroUsd)}`}
          </div>
          <div style={{ marginTop: 12, fontSize: headlineSize(value), fontWeight: 600, letterSpacing: "-0.045em", lineHeight: 1, color: OG_COLORS.mint }}>
            {`${value} held steady`}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", fontSize: 34, fontWeight: 600, letterSpacing: "-0.035em" }}>
          <OgMark size={40} color={OG_COLORS.paper} />
          <span style={{ marginLeft: 10 }}>latch</span>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      // An empty list would replace the built in font, so pass fonts only when they loaded.
      ...(display ? { fonts } : {}),
      // A card drawn with the fallback font is cached briefly so the proper one replaces it.
      headers: { "cache-control": display ? "public, max-age=86400, immutable" : "public, max-age=300" },
    },
  );
}
