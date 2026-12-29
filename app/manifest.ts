import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Pucca",
    short_name: "Pucca",
    description: 'From "I told you" to confirmed.',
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
