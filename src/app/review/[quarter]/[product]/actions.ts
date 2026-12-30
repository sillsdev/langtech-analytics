"use server";

import { notFound, redirect } from "next/navigation";
import { database } from "@/database/database";
import { approveAsDepartment, approveAsOwner } from "@/figures/approve";
import { requirePerson } from "@/people/sign-in";

export async function approveAsOwnerAction(form: FormData) {
  const approval = await readApproval(form);
  const acceptsMissing = form.has("acceptsMissing");
  showResult(approval, await approveAsOwner(database(), { ...approval, acceptsMissing }));
}

export async function approveAsDepartmentAction(form: FormData) {
  const approval = await readApproval(form);
  showResult(approval, await approveAsDepartment(database(), approval));
}

async function readApproval(form: FormData) {
  const { email, roles } = await requirePerson(database());
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : notFound();
  };
  return {
    by: email,
    roles,
    product: text("product"),
    quarter: text("quarter"),
    now: new Date(),
    upTo: Number(text("upTo")),
  };
}

function showResult(
  { product, quarter }: { product: string; quarter: string },
  outcome: Awaited<ReturnType<typeof approveAsOwner>>,
): never {
  if (outcome === "refused") notFound();
  // Safe to put in an address: these are the name of a product and a quarter that exist.
  redirect(`/review/${quarter}/${product}${outcome === "approved" ? "" : "?again"}`);
}
