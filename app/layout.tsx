import type { Metadata } from "next";
import PuccaShell from "@/components/pucca-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pucca",
  description: "All in All Alagu Rajah",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body><PuccaShell>{children}</PuccaShell></body>
    </html>
  );
}
