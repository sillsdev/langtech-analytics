import { randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";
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

/**
 * Does the work again and again, while something else happens after its first query, then after its
 * second, and so on. For work that must give a right answer whenever that happens.
 */
export async function atEveryMoment(
  database: Pool,
  event: () => Promise<unknown>,
  work: (busy: Pool) => Promise<void>,
) {
  let happened = true;
  for (let moment = 1; happened; moment++) {
    happened = false;
    let queries = 0;
    const watch = <Connection extends Pool | PoolClient>(connection: Connection): Connection => {
      const query = async (text: string, values?: unknown[]) => {
        // eslint-disable-next-line no-restricted-syntax -- Only passes on the queries of the work.
        const answer = await connection.query(text, values);
        if (++queries === moment) {
          happened = true;
          await event();
        }
        return answer;
      };
      return Object.assign(Object.create(connection) as Connection, { query });
    };
    const busy = watch(database);
    busy.connect = (async () => watch(await database.connect())) as Pool["connect"];
    await work(busy);
  }
}
