import Link from "next/link";
import { signOutAction } from "./sign-in/actions";

/**
 * The bar at the top of every page. Without a name it is for a page that doesn't check who is signed
 * in.
 */
export function Header({ name }: { name?: string }) {
  return (
    <header>
      {/* eslint-disable-next-line @next/next/no-img-element -- The image of Next.js adds an inline
          style, which our content security policy blocks. */}
      <img src="/sil-logo.svg" alt="SIL" width={84} height={50} />
      <span className="site-name">LangTech Analytics</span>
      {name && (
        <>
          <nav aria-label="Main">
            <Link href="/" aria-current="true">
              Review
            </Link>
          </nav>
          <form action={signOutAction}>
            <span>{name}</span>
            <button>Sign out</button>
          </form>
        </>
      )}
    </header>
  );
}
