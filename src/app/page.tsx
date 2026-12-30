import { redirect } from "next/navigation";
import { database } from "@/database/database";
import { requirePerson } from "@/people/sign-in";
import { lastEndedQuarter, quarterName } from "@/periods/period";

export default async function HomePage() {
  await requirePerson(database());
  redirect(`/review/${quarterName(lastEndedQuarter(new Date()))}`);
}
