import type { Metadata, Viewport } from "next";
import PuccaShell from "@/components/pucca-shell";
import "./globals.css";

const title = "Pucca — Sonnaachu. Seidhaachu.";
const description = 'From "I told you" to confirmed. Capture household tasks, assign an owner, confirm the handoff, and close the loop.';
const shareImage = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "Pucca — Sonnaachu. Seidhaachu. Capture, assign, confirm, close.",
};

function metadataOrigin() {
  const deploymentHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  const candidates = [process.env.NEXT_PUBLIC_APP_URL?.trim(), deploymentHost && `https://${deploymentHost}`];
  for (const candidate of candidates) {
    if (candidate && URL.canParse(candidate)) {
      const url = new URL(candidate);
      if (url.protocol === "https:" || url.protocol === "http:") return new URL(url.origin);
    }
  }
  return new URL("http://localhost:3000");
}

export const metadata: Metadata = {
  metadataBase: metadataOrigin(),
  title,
  description,
  applicationName: "Pucca",
  appleWebApp: { capable: true, title: "Pucca", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icon.png", sizes: "64x64", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: { title, description, type: "website", siteName: "Pucca", images: [shareImage] },
  twitter: { card: "summary_large_image", title, description, images: [shareImage] },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#fffdfa",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body><PuccaShell>{children}</PuccaShell></body>
    </html>
  );
}
