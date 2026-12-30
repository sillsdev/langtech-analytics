import type { Metadata } from "next";
import { connection } from "next/server";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";

const sourceSans = localFont({
  src: "./fonts/source-sans-3/font.woff2",
  weight: "200 900",
  variable: "--text-font",
});
const playfair = localFont({
  src: "./fonts/playfair-display/font.woff2",
  weight: "400 900",
  variable: "--title-font",
});

export const metadata: Metadata = {
  title: { default: "LangTech Analytics", template: "%s · LangTech Analytics" },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Render on each request: a stored page would carry an old nonce, and its scripts would not run.
  await connection();

  return (
    <html lang="en" className={`${sourceSans.variable} ${playfair.variable}`}>
      <body>{children}</body>
    </html>
  );
}
