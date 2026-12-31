"use server";

import { notFound, redirect } from "next/navigation";
import { database } from "@/database/database";
import {
  approveAsDepartment,
  approveAsOwner,
  reopen,
  type Outcome,
  type ReopenOutcome,
} from "@/figures/approve";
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

export async function reopenAction(form: FormData) {
  const request = await readDecision(form);
  const reason = read(form, "reason");
  const finalSince = read(form, "finalSince");
  showResult(request, await reopen(database(), { ...request, reason, finalSince }));
}

const readApproval = async (form: FormData) => ({
  ...(await readDecision(form)),
  upTo: Number(read(form, "upTo")),
});

async function readDecision(form: FormData) {
  const { email, roles } = await requirePerson(database());
  return {
    by: email,
    roles,
    product: read(form, "product"),
    quarter: read(form, "quarter"),
    now: new Date(),
  };
}

function read(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : notFound();
}

/** What the address says after each outcome, so that the page can explain it. */
const messages = {
  approved: "",
  "figures missing": "?again=approve",
  "figures changed": "?again=approve",
  reopened: "",
  "reason refused": "?again=reason",
  "not final": "?again=reopen",
};

function showResult(
  { product, quarter }: { product: string; quarter: string },
  outcome: Outcome | ReopenOutcome,
): never {
  if (outcome === "refused") notFound();
  // Safe to put in an address: these are the name of a product and a quarter that exist.
  redirect(`/review/${quarter}/${product}${messages[outcome]}`);
}
