"use server";

import { redirect } from "next/navigation";
import { database } from "@/database/database";
import { signInAs, signOut } from "@/people/sign-in";

export async function signInAction(form: FormData) {
  const email = form.get("email");
  if (typeof email === "string") await signInAs(database(), email);
  redirect("/");
}

export async function signOutAction() {
  await signOut();
  redirect("/sign-in");
}
