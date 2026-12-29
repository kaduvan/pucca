import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import PuccaShell from "@/components/pucca-shell";
import { appName, brandTitle, shareImageAlt, shortSubtitle } from "@/lib/branding";
import "./globals.css";

const geist = localFont({
  src: "./fonts/geist-latin-wght-normal.woff2",
  weight: "100 900",
  variable: "--font-interface",
  display: "swap",
});

const sourceSerif = localFont({
  src: "./fonts/source-serif-4-latin-wght-normal.woff2",
  weight: "200 900",
  variable: "--font-headline",
  display: "swap",
  preload: false,
});

const title = brandTitle;
const description = shortSubtitle;
const shareImage = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: shareImageAlt,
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
  applicationName: appName,
  appleWebApp: { capable: true, title: appName, statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icon.png", sizes: "64x64", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: { title, description, type: "website", siteName: appName, images: [shareImage] },
  twitter: { card: "summary_large_image", title, description, images: [shareImage] },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#fffdf9",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className={`${geist.variable} ${sourceSerif.variable}`}><PuccaShell>{children}</PuccaShell></body>
    </html>
  );
}
