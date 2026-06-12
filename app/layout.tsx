import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Seeker",
  description: "Founder-led community signal and drafting console"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
