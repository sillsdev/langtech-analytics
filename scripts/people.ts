import { database } from "@/database/database";
import { addPerson, giveRole } from "@/people/people";

const help = `Make the first administrator, who gives everyone else a role. Set DATABASE_URL first.

  pnpm people add <email> "<name>"          add a person, without a role
  pnpm people make-administrator <email>    give this person the role of administrator`;

const [command, email, name] = process.argv.slice(2);

if (command === "add" && email && name) {
  await addPerson(database(), { by: "command line", email, name });
  console.log(`Added ${name}.`);
} else if (command === "make-administrator" && email) {
  await giveRole(database(), { by: "command line", email, role: { role: "administrator" } });
  console.log(`${email} is an administrator.`);
} else {
  console.log(help);
  process.exitCode = 1;
}
