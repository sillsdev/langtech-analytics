import type { Pool, PoolClient } from "pg";

/** Notes who did what. */
export async function writeLog(client: PoolClient, by: string, action: string) {
  await client.query("insert into log (by, action) values ($1, $2)", [by, action]);
}

/** Removes what is older than 12 months. Apart from writing, so that the app itself never deletes. */
export async function cleanLog(database: Pool) {
  await database.query("delete from log where at < now() - interval '12 months'");
}
