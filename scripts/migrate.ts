import { database } from "@/database/database";
import { migrate } from "@/database/migrate";

const names = await migrate(database());
console.log(names.length > 0 ? `Ran ${names.join(", ")}.` : "The database is up to date.");
