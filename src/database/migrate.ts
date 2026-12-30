import { readdir, readFile } from "node:fs/promises";
import type { Pool } from "pg";
import { transaction } from "./database";

/** Runs the files in `migrations/` that this database hasn't had yet, and returns their names. */
export function migrate(pool: Pool): Promise<string[]> {
  return transaction(pool, async (client) => {
    // One at a time, or two deployments at the same moment would run the same file. The second one
    // waits until the first is done, however long that takes.
    await client.query("set local lock_timeout = 0");
    await client.query("select pg_advisory_xact_lock(1)");
    await client.query("create table if not exists migrations (name text primary key)");
    const { rows } = await client.query<{ name: string }>("select name from migrations");
    const done = new Set(rows.map(({ name }) => name));

    // Only SQL: an editor or macOS may leave other files there.
    const waiting = (await readdir("migrations"))
      .filter((name) => name.endsWith(".sql") && !done.has(name))
      .sort();
    for (const name of waiting) {
      // eslint-disable-next-line no-restricted-syntax -- The text is a file of ours, not input.
      await client.query(await readFile(`migrations/${name}`, "utf8"));
      await client.query("insert into migrations (name) values ($1)", [name]);
    }
    return waiting;
  });
}
