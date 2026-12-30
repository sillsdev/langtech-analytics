import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "../header";
import { signOutAction } from "../sign-in/actions";

export const metadata: Metadata = { title: "No access" };

/** Open to everyone, so it says nothing about who is signed in or what the system holds. */
export default function NoAccessPage() {
  return (
    <>
      <Header />
      <main>
        <h1>You don’t have access yet</h1>
        <p>Ask an administrator of LangTech Analytics to give you a role.</p>
        <p>
          <Link href="/">Try again</Link>
        </p>
        <form action={signOutAction}>
          <button>Sign out</button>
        </form>
      </main>
    </>
  );
}
