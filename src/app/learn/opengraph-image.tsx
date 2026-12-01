import { OG_COLORS } from "@/server/og-mark";
import { OG_CONTENT_TYPE, OG_SIZE, OG_TONES, OgPageLayout, ogImage } from "@/server/og-page";

export const alt = "Learn how Latch works, in plain words: latch, earn, unlatch.";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

const STEPS = [
  { title: "Latch", detail: "Your SOL's dollar value holds" },
  { title: "Earn", detail: "It usually pays you hourly" },
  { title: "Unlatch", detail: "Any time, in one tap" },
];

export default function Image() {
  return ogImage(
    <OgPageLayout
      tone={OG_TONES.mint}
      headline="How Latch works,"
      accent="in plain words."
      sub="What it costs, how it earns, the risks and how it keeps you safe."
      art={
        <div style={{ display: "flex", flexDirection: "column", width: 440 }}>
          {STEPS.map((step, index) => (
            <div
              key={step.title}
              style={{ display: "flex", alignItems: "center", marginTop: index === 0 ? 0 : 18, padding: "22px 26px", borderRadius: 32, background: OG_COLORS.paper }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 60,
                  height: 60,
                  borderRadius: 30,
                  background: OG_COLORS.forest,
                  color: OG_COLORS.mint,
                  fontSize: 30,
                  fontWeight: 600,
                  marginRight: 22,
                }}
              >
                {String(index + 1)}
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div style={{ fontSize: 32, fontWeight: 600, letterSpacing: "-0.03em", color: OG_COLORS.ink }}>{step.title}</div>
                <div style={{ fontSize: 22, fontWeight: 500, color: OG_COLORS.muted }}>{step.detail}</div>
              </div>
            </div>
          ))}
        </div>
      }
    />,
  );
}
