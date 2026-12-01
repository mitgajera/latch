import { OG_COLORS, OgMark } from "@/server/og-mark";
import { OG_CONTENT_TYPE, OG_SIZE, OG_TONES, OgBrand, ogImage } from "@/server/og-page";

export const alt = "Latch. Lock the dollar value of your SOL. Keep the SOL. SOL fell 18% this week while a latched $2,450 held steady.";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

const tone = OG_TONES.forest;
const headline = { fontSize: 74, fontWeight: 600, letterSpacing: "-0.045em", lineHeight: 1.02 } as const;

// SOL sliding through a rough week, drawn in a 400 x 150 box. The latched line sits at y 40.
const MARKET = "0,40 30,30 60,52 90,36 120,70 150,58 180,92 210,80 240,112 270,98 300,126 330,108 360,134 400,124";

function HeroCard() {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: 460,
        padding: "30px 30px 26px",
        borderRadius: 36,
        background: OG_COLORS.paper,
        color: OG_COLORS.ink,
        boxShadow: "0 40px 80px rgba(0, 0, 0, 0.35)",
        transform: "rotate(-2deg)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", fontSize: 22, fontWeight: 500, color: OG_COLORS.muted }}>
          <OgMark size={30} color={OG_COLORS.forest} />
          <span style={{ marginLeft: 10 }}>10 SOL latched</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", padding: "7px 16px", borderRadius: 20, background: OG_COLORS.mint, color: OG_COLORS.mintInk, fontSize: 20, fontWeight: 600 }}>
          <div style={{ width: 10, height: 10, borderRadius: 5, background: OG_COLORS.live, marginRight: 8 }} />
          Held steady
        </div>
      </div>
      <div style={{ marginTop: 18, fontSize: 70, fontWeight: 600, letterSpacing: "-0.045em", lineHeight: 1 }}>$2,450.00</div>
      <div style={{ marginTop: 6, fontSize: 22, fontWeight: 500, color: OG_COLORS.muted }}>Your dollar value, locked</div>
      <div style={{ display: "flex", marginTop: 22 }}>
        <svg width={400} height={150} viewBox="0 0 400 150">
          <line x1="0" y1="20" x2="400" y2="20" stroke={OG_COLORS.line} strokeWidth="2" />
          <line x1="0" y1="75" x2="400" y2="75" stroke={OG_COLORS.line} strokeWidth="2" />
          <line x1="0" y1="130" x2="400" y2="130" stroke={OG_COLORS.line} strokeWidth="2" />
          <polyline points={MARKET} fill="none" stroke={OG_COLORS.market} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
          <line x1="8" y1="40" x2="392" y2="40" stroke={OG_COLORS.forest} strokeWidth="9" strokeLinecap="round" />
          <circle cx="392" cy="40" r="9" fill={OG_COLORS.forest} />
          <circle cx="400" cy="124" r="7" fill={OG_COLORS.market} />
        </svg>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 18, paddingTop: 18, borderTop: `2px solid ${OG_COLORS.line}`, fontSize: 22 }}>
        <div style={{ display: "flex", alignItems: "center", fontWeight: 500, color: OG_COLORS.muted }}>
          <div style={{ width: 22, height: 4, borderRadius: 2, background: OG_COLORS.market, marginRight: 10 }} />
          SOL this week
        </div>
        <div style={{ fontWeight: 600, color: OG_COLORS.riskInk }}>-18%</div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10, fontSize: 22 }}>
        <div style={{ display: "flex", alignItems: "center", fontWeight: 500, color: OG_COLORS.muted }}>
          <div style={{ width: 22, height: 6, borderRadius: 3, background: OG_COLORS.forest, marginRight: 10 }} />
          Your latched SOL
        </div>
        <div style={{ fontWeight: 600, color: OG_COLORS.forest }}>$2,450 held</div>
      </div>
    </div>
  );
}

export default function Image() {
  return ogImage(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        padding: "60px 64px 60px 76px",
        color: tone.text,
        backgroundColor: tone.background,
        backgroundImage: "radial-gradient(circle at 82% 45%, rgba(205, 238, 221, 0.22) 0%, rgba(15, 61, 48, 0) 55%)",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 590 }}>
        <OgBrand tone={tone} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={headline}>Lock the dollar</div>
          <div style={headline}>value of your SOL.</div>
          <div style={{ ...headline, marginTop: 4, color: tone.accent }}>Keep the SOL.</div>
          <div style={{ marginTop: 26, fontSize: 28, fontWeight: 500, letterSpacing: "-0.02em", color: tone.soft }}>One tap. Unlatch any time. Built on Phoenix.</div>
        </div>
      </div>
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
        <HeroCard />
      </div>
    </div>,
  );
}
