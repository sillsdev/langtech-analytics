import { redirect } from "next/navigation";
import { database } from "@/database/database";
import { requirePerson } from "@/people/sign-in";
import { quarterOf, moveQuarter, quarterName } from "@/periods/period";

/** Opens the last quarter that ended, because that is the one to review. */
export default async function HomePage() {
  await requirePerson(database());
  redirect(`/review/${quarterName(moveQuarter(quarterOf(new Date()), -1).firstDay)}`);
}
