"use server";

import { notFound, redirect } from "next/navigation";
import { readField } from "@/app/form";
import { database } from "@/database/database";
import { addMetric, changeMetric, type Typed } from "@/figures/manage-metrics";
import { requirePerson } from "@/people/sign-in";

/** What was typed and why it was not saved, so that nobody has to type it again. */
export interface Refused {
  problem: string;
  typed: Typed & { product: string };
}

const problems = {
  "name in the API not allowed":
    "Start the name in the API with a letter, and use only small letters and digits, with _ between words.",
  "name in the API taken": "This name in the API is in use. Choose another one.",
  "name not allowed": "Write a name of 1 to 100 characters, on one line.",
  "name taken": "Another metric has this name. Choose another one.",
  "text not allowed": "Write what it counts in 1 to 500 characters, on one line.",
  "has figures":
    "Figures came in for this metric, so its name in the API and whether months add up can’t change any more.",
};

export async function addMetricAction(_: Refused | undefined, form: FormData): Promise<Refused> {
  const { email: by } = await requirePerson(database());
  const typed = readTyped(form);
  return showResult(await addMetric(database(), { by, ...typed }), typed);
}

export async function changeMetricAction(_: Refused | undefined, form: FormData): Promise<Refused> {
  const { email: by } = await requirePerson(database());
  const { product, ...typed } = readTyped(form);
  const id = Number(readField(form, "id"));
  return showResult(await changeMetric(database(), { by, id, ...typed }), { product, ...typed });
}

const readTyped = (form: FormData) => ({
  product: readField(form, "product"),
  apiName: readField(form, "apiName"),
  name: readField(form, "name"),
  counts: readField(form, "counts"),
  about: readField(form, "about"),
  addsUp: readField(form, "addsUp"),
});

function showResult(
  outcome: "saved" | "refused" | keyof typeof problems,
  typed: Refused["typed"],
): Refused {
  if (outcome === "refused") notFound();
  if (outcome === "saved") redirect("/metric-definitions");
  return { problem: problems[outcome], typed };
}
