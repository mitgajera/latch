import { OG_COLORS, OgMark } from "@/server/og-mark";
import { OG_CONTENT_TYPE, OG_SIZE, OG_TONES, OgPageLayout, ogImage } from "@/server/og-page";

export const alt = "Latch profile. Your SOL stays in your own account, and only your wallet can withdraw it.";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

const ROWS = [
  { label: "Phoenix account", value: "Yours" },
  { label: "Withdraws", value: "Only your wallet" },
];

export default function Image() {
  return ogImage(
    <OgPageLayout
      tone={OG_TONES.paper}
      headline="Your SOL,"
      accent="your account."
      sub="Latch keeps your SOL in your own Phoenix account. Only your wallet can withdraw it."
      art={
        <div style={{ display: "flex", flexDirection: "column", width: 420, padding: 34, borderRadius: 40, background: OG_COLORS.forest, color: OG_COLORS.paper }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <OgMark size={52} color={OG_COLORS.mint} />
            <div style={{ display: "flex", padding: "8px 18px", borderRadius: 20, background: OG_COLORS.mint, color: OG_COLORS.mintInk, fontSize: 22, fontWeight: 600 }}>
              Your wallet
            </div>
          </div>
          <div style={{ marginTop: 34, fontSize: 44, fontWeight: 600, letterSpacing: "-0.03em" }}>7xKp…3fQa</div>
          {ROWS.map((row) => (
            <div
              key={row.label}
              style={{ display: "flex", justifyContent: "space-between", marginTop: 22, paddingTop: 22, borderTop: "2px solid rgba(205, 238, 221, 0.25)", fontSize: 26 }}
            >
              <div style={{ color: OG_COLORS.forestSoft, fontWeight: 500 }}>{row.label}</div>
              <div style={{ fontWeight: 600 }}>{row.value}</div>
            </div>
          ))}
        </div>
      }
    />,
  );
}
