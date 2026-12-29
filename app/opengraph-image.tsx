import { ImageResponse } from "next/og";
import { appName, confirmationLine, shareImageAlt, tagline } from "@/lib/branding";

export const alt = shareImageAlt;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div style={{
      display: "flex", flexDirection: "column", width: "100%", height: "100%",
      background: "#f8f6ef", color: "#173e31", padding: "66px 76px", justifyContent: "space-between",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 26 }}>
        <div style={{
          display: "flex", width: 96, height: 96, borderRadius: 25, background: "#215442",
          alignItems: "center", justifyContent: "center",
        }}>
          <svg width={65} height={65} viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <path d="M11 30 32 12l21 18v20a4 4 0 0 1-4 4H15a4 4 0 0 1-4-4Z" stroke="#fffdfa" strokeWidth="4" strokeLinejoin="round" />
            <path d="m22 35 7 7 14-14" stroke="#cde5bd" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <div style={{ display: "flex", fontWeight: 800, fontSize: 82, letterSpacing: -5 }}>{appName}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontSize: 73, fontWeight: 800, letterSpacing: -3 }}>{tagline}</div>
        <div style={{ fontSize: 38, color: "#59635a" }}>{confirmationLine}</div>
      </div>
      <div style={{ display: "flex", gap: 15 }}>
        {["Capture", "Assign", "Confirm", "Close"].map((step) => (
          <div key={step} style={{
            display: "flex", borderRadius: 18, padding: "16px 28px", background: "#e7efe4",
            border: "1px solid #cbdacd", fontSize: 26, fontWeight: 700,
          }}>{step}</div>
        ))}
      </div>
    </div>,
    size,
  );
}
