import { database } from "@/database/database";
import { migrate } from "@/database/migrate";
import { cleanLog } from "@/people/log";

const names = await migrate(database());
// Here, because every release runs this.
await cleanLog(database());
console.log(names.length > 0 ? `Ran ${names.join(", ")}.` : "The database is up to date.");
