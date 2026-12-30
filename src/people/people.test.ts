import { beforeEach, describe, expect, it } from "vitest";
import { testDatabase } from "@/database/testing";
import { cleanLog } from "./log";
import { addPerson, giveRole, listPeople, rolesOf, takeRole } from "./people";
import type { Role } from "./permissions";

const database = await testDatabase();
const admin = "admin@example.org";
const ann = "ann@example.org";
const administrator: Role = { role: "administrator" };
const approver: Role = { role: "approver" };
let owner: Role;

beforeEach(async () => {
  await database.query("truncate people, products, log cascade");
  owner = await ownerOfNew("maple", "Maple");
  await addPerson(database, { by: admin, email: ann, name: "Ann" });
});

/** Adds a product and returns the role of its owner. */
async function ownerOfNew(slug: string, name: string): Promise<Role> {
  const { rows } = await database.query<{ id: number }>(
    "insert into products (slug, name) values ($1, $2) returning id",
    [slug, name],
  );
  return { role: "owner", productId: rows[0]?.id ?? 0 };
}

async function log(): Promise<string[]> {
  const { rows } = await database.query<{ line: string }>(
    "select by || ' ' || action as line from log order by id",
  );
  return rows.map(({ line }) => line);
}

describe("a person", () => {
  it("has no roles at first, just like someone we don't know", async () => {
    expect(await rolesOf(database, ann)).toEqual([]);
    expect(await rolesOf(database, "nobody@example.org")).toEqual([]);
  });

  it("can't be added with an address that is in use, which would give them those roles", async () => {
    await giveRole(database, { by: admin, email: ann, role: owner });

    await expect(
      addPerson(database, { by: admin, email: ann, name: "Another Ann" }),
    ).rejects.toThrow("duplicate key");
  });

  it.each([
    "Ann@example.org",
    "ann",
    "ann @example.org",
    "",
    // An invisible character, and a Cyrillic letter that looks like an a.
    "ann\u200b@example.org",
    "\u0430nn@example.org",
  ])("can't have the email address '%s'", async (email) => {
    await expect(addPerson(database, { by: admin, email, name: "Ann" })).rejects.toThrow(
      "check constraint",
    );
  });
});

it("people are listed by name", async () => {
  await addPerson(database, { by: admin, email: "zoe@example.org", name: "Aaron" });

  expect(await listPeople(database)).toEqual([
    { email: "zoe@example.org", name: "Aaron" },
    { email: ann, name: "Ann" },
  ]);
});

describe("roles", () => {
  it("can be given and taken away, each at once", async () => {
    for (const role of [administrator, approver, owner])
      await giveRole(database, { by: admin, email: ann, role });
    expect(await rolesOf(database, ann)).toEqual([administrator, approver, owner]);

    await takeRole(database, { by: admin, email: ann, role: approver });
    expect(await rolesOf(database, ann)).toEqual([administrator, owner]);
    await takeRole(database, { by: admin, email: ann, role: administrator });
    expect(await rolesOf(database, ann)).toEqual([owner]);
  });

  it("are taken away for one product only, and from one person only", async () => {
    const other = await ownerOfNew("birch", "Birch");
    await addPerson(database, { by: admin, email: "ben@example.org", name: "Ben" });
    for (const role of [owner, other]) await giveRole(database, { by: admin, email: ann, role });
    await giveRole(database, { by: admin, email: "ben@example.org", role: owner });

    await takeRole(database, { by: admin, email: ann, role: owner });

    expect(await rolesOf(database, ann)).toEqual([other]);
    expect(await rolesOf(database, "ben@example.org")).toEqual([owner]);
  });

  it("are written to the log after the person was added, with who did it", async () => {
    await giveRole(database, { by: admin, email: ann, role: owner });
    await giveRole(database, { by: admin, email: ann, role: approver });
    await takeRole(database, { by: admin, email: ann, role: owner });
    await giveRole(database, { by: admin, email: ann, role: administrator });

    expect(await log()).toEqual([
      "admin@example.org added ann@example.org",
      "admin@example.org gave ann@example.org the role owner of Maple (maple)",
      "admin@example.org gave ann@example.org the role approver",
      "admin@example.org took from ann@example.org the role owner of Maple (maple)",
      "admin@example.org gave ann@example.org the role administrator",
    ]);
  });

  it("stay as they were when the log can't be written", async () => {
    await giveRole(database, { by: admin, email: ann, role: owner });
    await database.query("alter table log add constraint broken check (false) not valid");

    try {
      const change = { by: admin, email: ann };
      await expect(giveRole(database, { ...change, role: approver })).rejects.toThrow("broken");
      await expect(takeRole(database, { ...change, role: owner })).rejects.toThrow("broken");
    } finally {
      await database.query("alter table log drop constraint broken");
    }

    expect(await rolesOf(database, ann)).toEqual([owner]);
  });

  it("change nothing, and leave no line in the log, when there is nothing to change", async () => {
    await giveRole(database, { by: admin, email: ann, role: owner });
    await giveRole(database, { by: admin, email: ann, role: owner });
    await takeRole(database, { by: admin, email: ann, role: approver });

    expect(await rolesOf(database, ann)).toEqual([owner]);
    expect(await log()).toHaveLength(2);
  });

  it("can't be given to someone we don't know", async () => {
    await expect(
      giveRole(database, { by: admin, email: "nobody@example.org", role: owner }),
    ).rejects.toThrow("no person nobody@example.org");
  });

  it("have to be taken away, and so logged, before a person can be deleted", async () => {
    await giveRole(database, { by: admin, email: ann, role: owner });
    await expect(database.query("delete from people")).rejects.toThrow("foreign key");

    await takeRole(database, { by: admin, email: ann, role: owner });
    await database.query("delete from people");

    expect(await log()).toHaveLength(3);
  });

  it.each([
    ["an owner of nothing", "owner", false],
    ["an administrator of one product", "administrator", true],
    ["an unknown role", "boss", false],
  ])("can't be %s, not even in the database", async (_, role, withProduct) => {
    const work = database.query(
      `insert into roles (person_id, role, product_id)
      select people.id, $1, case when $2 then products.id end
      from people, products`,
      [role, withProduct],
    );

    await expect(work).rejects.toThrow("check constraint");
  });
});

it("cleaning the log removes what is older than 12 months, and nothing else", async () => {
  await database.query("truncate log");
  await database.query(
    `insert into log (at, by, action) values
      (now() - interval '12 months 1 day', 'old@example.org', 'did something'),
      (now() - interval '11 months', 'recent@example.org', 'did something')`,
  );

  await cleanLog(database);

  expect(await log()).toEqual(["recent@example.org did something"]);
});
