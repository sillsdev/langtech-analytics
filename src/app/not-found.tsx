import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

// The standard page of Next.js uses inline styles, which our content security policy blocks.
export default function NotFoundPage() {
  return (
    <main>
      <h1>Page not found</h1>
      <p>
        <Link href="/">Go to the start page</Link>
      </p>
    </main>
  );
}
