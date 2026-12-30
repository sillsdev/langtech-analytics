import { inspect } from "node:util";
import { expect, it, vi } from "vitest";
import { testDatabase } from "@/database/testing";
import { answer } from "./responses";

const database = await testDatabase();

it("tells the caller nothing about an unexpected error, and logs no values from the query", async () => {
  const add = () =>
    database.query("insert into products (slug, name) values ($1, 'Maple')", ["private-value"]);
  await add();
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

  const response = await answer(async () => {
    await add();
    return new Response();
  });

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ problem: "Something went wrong on our side." });
  const logged = inspect(log.mock.calls);
  expect(logged).toContain("duplicate key");
  expect(logged).not.toContain("private-value");
});
