import { notFound } from "next/navigation";

/** Reads a text field of a form. Our own forms always send every field. */
export function readField(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : notFound();
}
