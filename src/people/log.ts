import type { Pool, PoolClient } from "pg";

/** Notes who did what. */
export async function writeLog(client: PoolClient, by: string, action: string) {
  await client.query("insert into log (by, action) values ($1, $2)", [by, action]);
}

/**
 * Whether people can see this text, on one line and in one direction, so that nobody can make the log
 * look different from what it says.
 */
export const isPlainLine = (text: string, maxLength: number) =>
  Array.from(text).length <= maxLength &&
  /^[^\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]+$/u.test(text) &&
  /[^\s\p{Default_Ignorable_Code_Point}]/u.test(text);

/** Removes what is older than 12 months. Apart from writing, so that the app itself never deletes. */
export async function cleanLog(database: Pool) {
  await database.query("delete from log where at < now() - interval '12 months'");
}
