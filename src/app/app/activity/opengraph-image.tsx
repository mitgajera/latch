import { OG_COLORS } from "@/server/og-mark";
import { OG_CONTENT_TYPE, OG_SIZE, OG_TONES, OgPageLayout, ogImage } from "@/server/og-page";

export const alt = "Latch activity. Every latch, unlatch and earning, in one place.";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

const ROWS = [
  { dot: OG_COLORS.forest, title: "Latched 10 SOL", detail: "$2,450.00 held", amount: "" },
  { dot: OG_COLORS.live, title: "Earned", detail: "While latched", amount: "+$0.42" },
  { dot: OG_COLORS.market, title: "Unlatched 4 SOL", detail: "Back in your wallet", amount: "" },
];

export default function Image() {
  return ogImage(
    <OgPageLayout
      tone={OG_TONES.canvas}
      headline="Every latch,"
      accent="in one place."
      sub="Each latch, unlatch and earning, with the dollar value it held."
      art={
        <div style={{ display: "flex", flexDirection: "column", width: 440, padding: "14px 30px", borderRadius: 40, background: OG_COLORS.paper }}>
          {ROWS.map((row, index) => (
            <div
              key={row.title}
              style={{
                display: "flex",
                alignItems: "center",
                padding: "24px 0",
                borderTop: index === 0 ? "none" : `2px solid ${OG_COLORS.line}`,
              }}
            >
              <div style={{ width: 18, height: 18, borderRadius: 9, background: row.dot, marginRight: 20 }} />
              <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                <div style={{ fontSize: 30, fontWeight: 600, letterSpacing: "-0.03em", color: OG_COLORS.ink }}>{row.title}</div>
                <div style={{ fontSize: 22, fontWeight: 500, color: OG_COLORS.muted }}>{row.detail}</div>
              </div>
              {row.amount && <div style={{ fontSize: 30, fontWeight: 600, color: OG_COLORS.forest }}>{row.amount}</div>}
            </div>
          ))}
        </div>
      }
    />,
  );
}
