import type { Metadata } from "next";
import { database } from "@/database/database";
import { listPeople } from "@/people/people";
import { maySignInAsAnyone } from "@/people/sign-in";
import { signInAction } from "./actions";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main>
      <h1>LangTech Analytics</h1>
      {maySignInAsAnyone() ? (
        <PickPerson />
      ) : (
        <p>This site is being built. Nobody can sign in yet.</p>
      )}
    </main>
  );
}

async function PickPerson() {
  const people = await listPeople(database());
  return (
    <form action={signInAction}>
      <p>Who do you want to be? You can only choose while developing.</p>
      {people.length === 0 && <p>There is nobody yet. Run “pnpm example-data” first.</p>}
      <ul>
        {people.map(({ email, name }) => (
          <li key={email}>
            <button name="email" value={email}>
              {name}
            </button>
          </li>
        ))}
      </ul>
    </form>
  );
}
