import { randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { afterAll } from "vitest";
import { connect } from "./database";
import { migrate } from "./migrate";

// Always the database from compose.yaml, and never DATABASE_URL, which could be a real one.
const server = "postgres://postgres:local@127.0.0.1:5432";

/**
 * A new, empty database for one test file. It is removed when the tests in the file are done, so ask
 * for it at the top of the file: Vitest doesn't accept a clean-up from inside a test or a hook.
 */
export async function emptyDatabase(): Promise<Pool> {
  const name = `test_${randomBytes(8).toString("hex")}`;
  const admin = connect(`${server}/postgres`);
  // eslint-disable-next-line no-restricted-syntax -- A name can't be a value, and we made it here.
  await admin.query(`create database ${name}`);
  // Far from UTC, so that a query that forgets to ask for UTC gives another day.
  const pool = connect(`${server}/${name}?options=-c%20timezone%3DPacific/Auckland`);
  afterAll(async () => {
    await pool.end();
    // eslint-disable-next-line no-restricted-syntax -- The same name as above.
    await admin.query(`drop database ${name}`);
    await admin.end();
  });
  return pool;
}

/** The same, with our tables. */
export async function testDatabase(): Promise<Pool> {
  const pool = await emptyDatabase();
  await migrate(pool);
  return pool;
}
