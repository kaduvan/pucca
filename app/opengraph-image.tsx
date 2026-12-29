import { ImageResponse } from "next/og";
import { appName, confirmationLine, shareImageAlt, tagline } from "@/lib/branding";

export const alt = shareImageAlt;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div style={{
      display: "flex", flexDirection: "column", width: "100%", height: "100%",
      background: "#f7f4ee", color: "#282520", padding: "66px 76px", justifyContent: "space-between",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 26 }}>
        <div style={{
          display: "flex", width: 96, height: 96, borderRadius: 20, background: "#772f3b",
          alignItems: "center", justifyContent: "center",
        }}>
          <svg width={65} height={65} viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <path d="M11 30 32 12l21 18v20a4 4 0 0 1-4 4H15a4 4 0 0 1-4-4Z" stroke="#fffdf9" strokeWidth="4" strokeLinejoin="round" />
            <path d="m22 35 7 7 14-14" stroke="#f2d5d6" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <div style={{ display: "flex", fontWeight: 800, fontSize: 82, letterSpacing: -5 }}>{appName}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontSize: 73, fontWeight: 800, letterSpacing: -3 }}>{tagline}</div>
        <div style={{ fontSize: 38, color: "#635c52" }}>{confirmationLine}</div>
      </div>
      <div style={{ display: "flex", gap: 15 }}>
        {["Capture", "Assign", "Confirm", "Close"].map((step) => (
          <div key={step} style={{
            display: "flex", borderRadius: 9, padding: "16px 28px", background: "#f2e7e7",
            border: "1px solid #dac5c7", fontSize: 26, fontWeight: 700,
          }}>{step}</div>
        ))}
      </div>
    </div>,
    size,
  );
}
