import { beforeEach, describe, expect, it, vi } from "vitest";
import { transaction } from "./database";
import { migrate } from "./migrate";
import { emptyDatabase } from "./testing";

const pool = await emptyDatabase();

describe("migrate", () => {
  it("runs every file once, also when two deployments start at the same moment", async () => {
    const [first, second] = await Promise.all([migrate(pool), migrate(pool)]);

    expect([...first, ...second]).toContain("0001_products_and_tokens.sql");
    expect(first.length * second.length).toBe(0);
    expect(await migrate(pool)).toEqual([]);
  });
});

describe("the pool", () => {
  it("goes on working when it loses a connection that nobody uses", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const busy = await pool.connect();
    const { rows } = await pool.query<{ pid: number }>("select pg_backend_pid() as pid");

    await busy.query("select pg_terminate_backend($1)", [rows[0]?.pid]);
    await vi.waitFor(() => {
      expect(warn).toHaveBeenCalled();
    });
    busy.release();

    expect((await pool.query("select 1")).rowCount).toBe(1);
  });
});

describe("transaction", () => {
  beforeEach(async () => {
    await pool.query("drop table if exists notes");
    await pool.query("create table notes (text text)");
  });

  async function notes(): Promise<string[]> {
    const { rows } = await pool.query<{ text: string }>("select text from notes");
    return rows.map(({ text }) => text);
  }

  it("keeps everything when the work succeeds", async () => {
    const result = await transaction(pool, async (client) => {
      await client.query("insert into notes values ('first')");
      await client.query("insert into notes values ('second')");
      return "done";
    });

    expect(result).toBe("done");
    expect(await notes()).toEqual(["first", "second"]);
  });

  it("keeps nothing when the work fails halfway", async () => {
    const work = transaction(pool, async (client) => {
      await client.query("insert into notes values ('first')");
      throw new Error("Halfway.");
    });

    await expect(work).rejects.toThrow("Halfway.");
    expect(await notes()).toEqual([]);
  });

  it("gives up when another one keeps a lock, so that it doesn't wait forever", async () => {
    await pool.query("insert into notes values ('locked')");
    const holder = await pool.connect();
    await holder.query("begin");
    await holder.query("select from notes for update");

    const work = transaction(pool, (client) => client.query("select from notes for update"));

    await expect(work).rejects.toThrow("lock timeout");
    holder.release(true);
  });

  it("fails, keeps nothing and goes on working when the connection is lost", async () => {
    const work = transaction(pool, async (client) => {
      await client.query("insert into notes values ('first')");
      const { rows } = await client.query<{ pid: number }>("select pg_backend_pid() as pid");
      const lost = new Promise((resolve) => client.once("end", resolve));
      await pool.query("select pg_terminate_backend($1)", [rows[0]?.pid]);
      await lost;
      await client.query("insert into notes values ('second')");
    });

    await expect(work).rejects.toThrow();
    expect(await notes()).toEqual([]);
  });
});
