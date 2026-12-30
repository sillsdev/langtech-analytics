import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { Pool } from "pg";
import { findPerson } from "./people";

const cookieName = "development-person";

/**
 * Whether anyone may sign in as anyone, to try out the roles. Next.js fills this in when it builds the
 * site, so no setting of a running site can turn it on. `next.config.ts` refuses a build with true.
 */
export const maySignInAsAnyone = () => process.env.NODE_ENV === "development";

/** Who is signed in, with the roles they have now. Sends everyone else to the sign-in page. */
export async function requirePerson(database: Pool) {
  const email = maySignInAsAnyone() ? (await cookies()).get(cookieName)?.value : undefined;
  const person = email === undefined ? undefined : await findPerson(database, email);
  return person ?? redirect("/sign-in");
}

export async function signInAs(database: Pool, email: string) {
  if (!maySignInAsAnyone() || !(await findPerson(database, email))) notFound();
  (await cookies()).set(cookieName, email, { httpOnly: true, sameSite: "strict" });
}

export async function signOut() {
  (await cookies()).delete(cookieName);
}
