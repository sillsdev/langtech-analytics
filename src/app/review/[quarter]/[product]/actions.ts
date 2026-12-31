"use server";

import { notFound, redirect } from "next/navigation";
import { database } from "@/database/database";
import { approveAsOwner } from "@/figures/approve";
import { requirePerson } from "@/people/sign-in";

export async function approveAction(form: FormData) {
  const { email, roles } = await requirePerson(database());
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : notFound();
  };
  const product = text("product");
  const quarter = text("quarter");
  const outcome = await approveAsOwner(database(), {
    by: email,
    roles,
    product,
    quarter,
    now: new Date(),
    upTo: Number(text("upTo")),
    acceptsMissing: form.has("acceptsMissing"),
  });
  if (outcome === "refused") notFound();
  // Safe to put in an address: these are the name of a product and a quarter that exist.
  redirect(`/review/${quarter}/${product}${outcome === "approved" ? "" : "?again"}`);
}
