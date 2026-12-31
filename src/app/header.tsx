import Link from "next/link";
import { mayChangeSettings, type Role } from "@/people/permissions";
import { signOutAction } from "./sign-in/actions";

const pages = {
  Review: "/",
  Dashboard: "/dashboard",
  "Metric definitions": "/metric-definitions",
  Products: "/products",
};

interface SignedIn {
  /** Who is signed in. */
  name: string;
  roles: Role[];
  current: keyof typeof pages;
}

/**
 * The bar at the top of every page. Without a person it is for a page that doesn't check who is signed
 * in.
 */
export function Header({ signedIn }: { signedIn?: SignedIn }) {
  return (
    <header>
      <Link href="/" className="home">
        {/* eslint-disable-next-line @next/next/no-img-element -- The image of Next.js adds an inline
          style, which our content security policy blocks. */}
        <img src="/sil-logo.svg" alt="SIL" width={84} height={50} />
        <span className="site-name">LangTech Analytics</span>
      </Link>
      {signedIn && (
        <>
          <nav aria-label="Main">
            {/* Current is "true" and not "page", because Review is also current on the pages below it. */}
            {Object.entries(pages)
              .filter(([page]) => page !== "Products" || mayChangeSettings(signedIn.roles))
              .map(([page, address]) => (
                <Link
                  key={page}
                  href={address}
                  aria-current={page === signedIn.current ? "true" : undefined}
                >
                  {page}
                </Link>
              ))}
          </nav>
          <form action={signOutAction}>
            <span>{signedIn.name}</span>
            <button>Sign out</button>
          </form>
        </>
      )}
    </header>
  );
}
