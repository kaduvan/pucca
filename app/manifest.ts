import type { MetadataRoute } from "next";
import { appName, shortSubtitle } from "@/lib/branding";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: appName,
    short_name: appName,
    description: shortSubtitle,
    start_url: "/",
    scope: "/",
    display: "standalone",
    theme_color: "#fffdfa",
    background_color: "#f8f6ef",
    icons: [
      { src: "/icons/pucca-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/pucca-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/pucca-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
