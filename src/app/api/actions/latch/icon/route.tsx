import { ImageResponse } from "next/og";
import { ACTION_HEADERS } from "@/server/actions";
import { OG_COLORS, OgMark } from "@/server/og-mark";

// Square Blink icon: the mint monogram on forest.
export function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: OG_COLORS.forest,
        }}
      >
        <OgMark size={320} color={OG_COLORS.mint} />
      </div>
    ),
    {
      width: 512,
      height: 512,
      headers: {
        "Access-Control-Allow-Origin": ACTION_HEADERS["Access-Control-Allow-Origin"],
        "cache-control": "public, max-age=86400, immutable",
      },
    },
  );
}
