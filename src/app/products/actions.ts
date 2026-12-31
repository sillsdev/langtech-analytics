"use server";

import { refresh } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { readField } from "@/app/form";
import { database } from "@/database/database";
import { requirePerson } from "@/people/sign-in";
import {
  addNewProduct,
  changeSettings,
  makeToken,
  renameProduct,
  stopToken,
} from "@/products/manage";

export async function addProductAction(form: FormData) {
  const { email: by } = await requirePerson(database());
  const slug = readField(form, "slug");
  const outcome = await addNewProduct(database(), { by, slug, name: readField(form, "name") });
  switch (outcome) {
    case "refused":
      return notFound();
    case "added":
      return redirect(`/products/${slug}`);
    case "address taken":
      return redirect("/products?again=address-taken");
    case "name taken":
      return redirect("/products?again=name-taken");
    case "address not allowed":
      return redirect("/products?again=address");
    case "name not allowed":
      return redirect("/products?again=name");
  }
}

export async function renameProductAction(form: FormData) {
  const change = await readChange(form);
  const outcome = await renameProduct(database(), { ...change, name: readField(form, "name") });
  if (outcome === "refused") notFound();
  const again = {
    renamed: "",
    "name taken": "?again=name-taken",
    "name not allowed": "?again=name",
  };
  redirect(`/products/${change.product}${again[outcome]}`);
}

export async function changeSettingsAction(form: FormData) {
  const change = await readChange(form);
  const changes = form.getAll("metric").map((metric) => {
    if (typeof metric !== "string") notFound();
    return {
      metric,
      from: readField(form, `${metric} before`),
      to: readField(form, `${metric} after`),
    };
  });
  const outcome = await changeSettings(database(), { ...change, changes });
  if (outcome === "refused") notFound();
  redirect(`/products/${change.product}${outcome === "saved" ? "" : "?again=settings"}`);
}

export async function withdrawTokenAction(form: FormData) {
  const change = await readChange(form);
  const outcome = await stopToken(database(), { ...change, id: Number(readField(form, "id")) });
  if (outcome === "refused") notFound();
  // When someone else withdrew it already, the page shows that too.
  redirect(`/products/${change.product}`);
}

/**
 * Makes a token and gives it to the page that asked, which is the only place where it is ever shown. So
 * this doesn't go to another address, unlike the other actions.
 */
export async function makeTokenAction(product: string) {
  const { email: by } = await requirePerson(database());
  // Someone can call this with anything, whatever the type says.
  if (typeof product !== "string") notFound();
  const made = await makeToken(database(), { by, product });
  if (made === "refused") notFound();
  refresh();
  return made;
}

/** Who changes which product. The product is safe to put in an address when the change isn't refused. */
async function readChange(form: FormData) {
  const { email: by } = await requirePerson(database());
  return { by, product: readField(form, "product") };
}
