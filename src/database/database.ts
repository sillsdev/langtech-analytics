import { Pool, type PoolClient } from "pg";

let connected: Pool | undefined;

/** Connects on first use, because a build loads this code without a database. */
export function database(): Pool {
  connected ??= connect(process.env.DATABASE_URL);
  return connected;
}

export function connect(url: string | undefined): Pool {
  if (!url) throw new Error("Set DATABASE_URL to the address of the database.");
  // Without allowExitOnIdle, a script would keep running after its work is done.
  // When all connections are in use, a request fails after 5 seconds instead of waiting forever.
  const pool = new Pool({
    connectionString: url,
    allowExitOnIdle: true,
    connectionTimeoutMillis: 5_000,
  });
  // A database may close a connection that nobody uses. The pool then makes a new one when needed,
  // but without this listener the error would count as a crash.
  pool.on("error", (error) => {
    console.warn("An unused database connection was lost:", error.message);
  });
  return pool;
}

/** Runs queries that belong together: all of them count, or none. */
export async function transaction<Result>(
  pool: Pool,
  work: (client: PoolClient) => Promise<Result>,
): Promise<Result> {
  const client = await pool.connect();
  // When the connection is lost, the query that is running fails too, and that error is the one we
  // pass on. Without a listener, this second one would count as a crash.
  const ignore = () => undefined;
  client.on("error", ignore);
  try {
    // Whoever waits for a lock keeps a connection that others need. So nobody waits long for one, and
    // nobody keeps one open without doing anything.
    await client.query(
      `begin;
      set local lock_timeout = '2s';
      set local idle_in_transaction_session_timeout = '10s'`,
    );
    const result = await work(client);
    await client.query("commit");
    client.release();
    return result;
  } catch (error) {
    // Closing the connection undoes everything, also when it can no longer take a rollback.
    client.release(true);
    throw error;
  } finally {
    client.off("error", ignore);
  }
}

/** Runs queries that all see the database as it is at one moment, whatever arrives in between. */
export const snapshot = <Result>(pool: Pool, work: (client: PoolClient) => Promise<Result>) =>
  transaction(pool, async (client) => {
    await client.query("set transaction isolation level repeatable read, read only");
    return work(client);
  });
