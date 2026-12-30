import type { Metadata } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "LangTech Analytics", template: "%s · LangTech Analytics" },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Render on each request: a stored page would carry an old nonce, and its scripts would not run.
  await connection();

  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
