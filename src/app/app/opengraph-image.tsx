import { OG_COLORS } from "@/server/og-mark";
import { OG_CONTENT_TYPE, OG_SIZE, OG_TONES, OgLatchChart, OgPageLayout, ogImage } from "@/server/og-page";

export const alt = "Latch your SOL in one tap. Its dollar value holds steady, and you can unlatch any time.";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage(
    <OgPageLayout
      tone={OG_TONES.paper}
      headline="Latch your SOL"
      accent="in one tap."
      sub="Its dollar value holds steady through the big moments. Unlatch any time."
      art={
        <div style={{ display: "flex", flexDirection: "column", width: 420, padding: 32, borderRadius: 40, background: OG_COLORS.card }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 24, fontWeight: 500, color: OG_COLORS.forest }}>
            <div style={{ width: 12, height: 12, borderRadius: 6, background: OG_COLORS.forest, marginRight: 10 }} />
            Holding steady
          </div>
          <div style={{ marginTop: 10, fontSize: 64, fontWeight: 600, letterSpacing: "-0.04em", color: OG_COLORS.ink }}>$2,450.00</div>
          <div style={{ fontSize: 24, fontWeight: 500, color: OG_COLORS.muted }}>10 SOL latched</div>
          <div style={{ display: "flex", marginTop: 22 }}>
            <OgLatchChart width={356} height={70} market={OG_COLORS.market} latched={OG_COLORS.forest} />
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              marginTop: 26,
              height: 76,
              borderRadius: 38,
              background: OG_COLORS.ink,
              color: OG_COLORS.paper,
              fontSize: 30,
              fontWeight: 600,
            }}
          >
            Latch
          </div>
        </div>
      }
    />,
  );
}
