import { beforeEach, describe, expect, it, vi } from "vitest";
import { testDatabase } from "@/database/testing";
import { storeFigures } from "@/figures/store";
import { addPerson, giveRole, takeRole } from "@/people/people";
import type { Role } from "@/people/permissions";
import { parsePeriod } from "@/periods/period";
import {
  addNewProduct,
  changeSettings,
  loadProduct,
  loadProducts,
  makeToken,
  renameProduct,
  stopToken,
} from "./manage";
import { addProduct, checkToken, createToken, listProducts } from "./products";

const database = await testDatabase();
const administrator: Role = { role: "administrator" };
const approver: Role = { role: "approver" };
const now = new Date("2027-01-10T12:00:00Z"); // The last quarters that ended are FY27Q1 and FY26Q4.
const by = "adam@example.org";
const product = "maple";

let maple: number;

beforeEach(async () => {
  await database.query("truncate products, people, log cascade");
  await addProduct(database, { slug: "maple", name: "Maple" });
  await addProduct(database, { slug: "birch", name: "Birch" });
  maple = (await listProducts(database)).find(({ slug }) => slug === "maple")?.id ?? 0;
  await addPerson(database, { by: "test", email: by, name: "Adam" });
  await giveRole(database, { by: "test", email: by, role: administrator });
  await database.query("truncate log");
});

const log = async () =>
  (
    await database.query<{ line: string }>(
      "select by || ' ' || action as line from log order by id",
    )
  ).rows.map(({ line }) => line);

const page = (roles: Role[] = [administrator], slug = product) =>
  loadProduct(database, { roles, product: slug, now });

const settingOf = async (metric: string) =>
  (await page())?.settings.find((found) => found.metric === metric)?.setting;

const set = (metric: string, from: string, to: string, who = by) =>
  changeSettings(database, { by: who, product, changes: [{ metric, from, to }] });

/** Makes a token through the page, and gives its number and the token itself. */
async function newToken(slug = product) {
  const made = await makeToken(database, { by, product: slug });
  if (made === "refused") throw new Error("No token was made.");
  return made;
}

async function send(address: string, figures: Record<string, number>) {
  const [kind = "", text = ""] = address.split("/");
  const read = parsePeriod(kind, text);
  if ("problem" in read) throw new Error(read.problem);
  const { id } = await createToken(database, product);
  await storeFigures(database, { productId: maple, tokenId: id }, read.period, figures);
}

describe("who may do what", () => {
  const everything = {
    "add a product": () => addNewProduct(database, { by, slug: "oak", name: "Oak" }),
    "change a name": () => renameProduct(database, { by, product, name: "Red maple" }),
    "make a token": async () => {
      const made = await makeToken(database, { by, product });
      return made === "refused" ? made : "made";
    },
    "withdraw a token": async () => {
      const { id } = await createToken(database, product);
      return stopToken(database, { by, product, id });
    },
    "change a setting": () => set("downloads", "required", "desired"),
  };
  const lacks = ["refused", "refused", "refused", "refused"];

  it.each<[string, (id: number) => Role[], string[]]>([
    ["an administrator", () => [administrator], ["added", "renamed", "made", "withdrawn", "saved"]],
    ["an approver", () => [approver], [...lacks, "saved"]],
    ["an owner", (productId) => [{ role: "owner", productId }], [...lacks, "refused"]],
    ["a member", (productId) => [{ role: "member", productId }], [...lacks, "refused"]],
    ["someone without a role", () => [], [...lacks, "refused"]],
  ])("%s", async (_, rolesFor, outcomes) => {
    await takeRole(database, { by: "test", email: by, role: administrator });
    const roles = rolesFor(maple);
    for (const role of roles) await giveRole(database, { by: "test", email: by, role });
    await database.query("truncate log");

    const found: string[] = [];
    for (const work of Object.values(everything)) found.push(await work());

    expect(found).toEqual(outcomes);
    expect(await log()).toHaveLength(outcomes.filter((outcome) => outcome !== "refused").length);
    const isAdministrator = roles.includes(administrator);
    const seesPages = isAdministrator || roles.includes(approver);
    expect((await loadProducts(database, roles)) !== undefined).toBe(seesPages);
    expect((await page(roles)) !== undefined).toBe(seesPages);
    expect((await page(roles))?.tokens !== undefined).toBe(isAdministrator);
    expect((await loadProducts(database, roles))?.mayManage ?? false).toBe(isAdministrator);
  });

  it("is decided again at the moment of storing", async () => {
    const holder = await database.connect();
    await holder.query("begin");
    await holder.query("select from products where id = $1 for update", [maple]);

    const outcome = set("downloads", "required", "desired");
    await vi.waitFor(async () => {
      const { rowCount } = await database.query(
        "select from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
      );
      expect(rowCount).toBe(1);
    });
    await takeRole(database, { by: "test", email: by, role: administrator });
    await holder.query("commit");
    holder.release();

    expect(await outcome).toBe("refused");
    expect(await settingOf("downloads")).toBe("required");
  });

  it("is decided before anything waits, so that waiting doesn't show that a product exists", async () => {
    await addPerson(database, { by: "test", email: "mia@example.org", name: "Mia" });
    const holder = await database.connect();
    await holder.query("begin");
    await holder.query("select from products where id = $1 for update", [maple]);
    try {
      // Waiting for the lock would end in an error.
      expect(await makeToken(database, { by: "mia@example.org", product })).toBe("refused");
    } finally {
      await holder.query("rollback");
      holder.release();
    }
  });
});

describe("the list of products", () => {
  it("has the owners and the day on which figures last arrived", async () => {
    await addPerson(database, { by: "test", email: "owen@example.org", name: "Owen" });
    const role: Role = { role: "owner", productId: maple };
    await giveRole(database, { by: "test", email: "owen@example.org", role });
    await send("quarter/FY27Q1", { downloads: 1 });
    await send("week/2026-12-28", { downloads: 1 });
    await database.query("update submissions set received_at = '2027-01-04 20:00Z'");
    await database.query(
      "update submissions set received_at = '2027-01-05 20:00Z' where period_kind = 'week'",
    );

    expect((await loadProducts(database, [approver]))?.products).toEqual([
      expect.objectContaining({ slug: "birch", owners: [], lastArrival: null }),
      expect.objectContaining({ slug: "maple", owners: ["Owen"], lastArrival: "2027-01-05" }),
    ]);
  });
});

describe("a new product", () => {
  const add = (slug: string, name = "Oak") => addNewProduct(database, { by, slug, name });

  it("can't have the name of another one, also when two people add it at the same moment", async () => {
    expect(await add("maple-2", " maple ")).toBe("name taken");
    expect((await Promise.all([add("oak"), add("oak-2")])).toSorted()).toEqual([
      "added",
      "name taken",
    ]);
    expect(await log()).toHaveLength(1);
  });

  it("is in the list and in the log, with every metric required", async () => {
    expect(await add("oak-tree", " Oak tree ")).toBe("added");

    const found = await page([administrator], "oak-tree");
    expect(found?.product.name).toBe("Oak tree");
    expect(new Set(found?.settings.map(({ setting }) => setting))).toEqual(new Set(["required"]));
    expect(await log()).toEqual(["adam@example.org added the product Oak tree (oak-tree)"]);
  });

  it("can't have an address that is taken, also when two people add it at the same moment", async () => {
    expect(await add("maple")).toBe("address taken");
    expect((await Promise.all([add("oak"), add("oak")])).toSorted()).toEqual([
      "added",
      "address taken",
    ]);
    expect(await log()).toHaveLength(1);
  });

  it.each([
    "",
    "Oak",
    "oak tree",
    "oak/x",
    "-oak",
    "oak-",
    "oak--x",
    "öak",
    "oak\n",
    "a".repeat(51),
  ])("can't have the address '%s'", async (slug) => {
    expect(await add(slug)).toBe("address not allowed");
    expect(await log()).toEqual([]);
  });

  it.each(["", "  ", "Oak\nadam added", "\u200B", "O\u202Eak", "a".repeat(101)])(
    "can't have the name '%s'",
    async (name) => {
      expect(await add("oak", name)).toBe("name not allowed");
      expect(await renameProduct(database, { by, product, name })).toBe("name not allowed");
      expect(await log()).toEqual([]);
    },
  );
});

describe("another name", () => {
  it("leaves the address as it is, and is in the log with the old one", async () => {
    expect(await renameProduct(database, { by, product, name: "Red maple" })).toBe("renamed");

    expect((await page())?.product).toMatchObject({ slug: "maple", name: "Red maple" });
    expect(await log()).toEqual([
      "adam@example.org changed the name of the product maple from Maple to Red maple",
    ]);
  });

  it("can't be the name of another product", async () => {
    expect(await renameProduct(database, { by, product, name: "birch" })).toBe("name taken");

    expect((await page())?.product.name).toBe("Maple");
    expect(await log()).toEqual([]);
  });

  it("can be the same one with other capitals", async () => {
    expect(await renameProduct(database, { by, product, name: "MAPLE" })).toBe("renamed");
    expect((await page())?.product.name).toBe("MAPLE");
  });

  it("is not in the log when it is the same", async () => {
    expect(await renameProduct(database, { by, product, name: "Maple" })).toBe("renamed");
    expect(await log()).toEqual([]);
  });
});

describe("a token from the page", () => {
  it("works, next to an older one", async () => {
    const first = await newToken();
    const second = await newToken();

    expect(await checkToken(database, first.token)).toMatchObject({ slug: "maple" });
    expect(await checkToken(database, second.token)).toMatchObject({ slug: "maple" });
    expect(await log()).toEqual([
      `adam@example.org made token ${String(first.id)} for Maple (maple)`,
      `adam@example.org made token ${String(second.id)} for Maple (maple)`,
    ]);
  });

  it("is nowhere after it was made: not in the log, not in the list and not in the database", async () => {
    const { token } = await newToken();
    await checkToken(database, token);

    const { rows } = await database.query("select * from product_tokens");
    const everything = JSON.stringify([rows, await log(), await page()]);
    expect(everything).not.toContain(token.slice("lta_".length));
  });

  it("is listed without its hash", async () => {
    const { id } = await newToken();

    expect((await page())?.tokens).toEqual([
      { id, created_at: expect.any(Date) as Date, last_used_at: null, withdrawn_at: null },
    ]);
  });

  it("stops at once when it is withdrawn, and only once", async () => {
    const old = await newToken();
    const next = await newToken();
    await database.query("truncate log");

    expect(await stopToken(database, { by, product, id: old.id })).toBe("withdrawn");
    expect(await stopToken(database, { by, product, id: old.id })).toBe("not in use");

    expect(await checkToken(database, old.token)).toBeUndefined();
    expect(await checkToken(database, next.token)).toMatchObject({ slug: "maple" });
    expect(await log()).toEqual([
      `adam@example.org withdrew token ${String(old.id)} of Maple (maple)`,
    ]);
  });

  it.each([NaN, -1, 0, 1.5, 2 ** 31, Infinity])("can't be withdrawn as number %s", async (id) => {
    expect(await stopToken(database, { by, product, id })).toBe("not in use");
  });

  it("can't be withdrawn on the page of another product", async () => {
    const { id, token } = await newToken("birch");

    expect(await stopToken(database, { by, product, id })).toBe("not in use");
    expect(await checkToken(database, token)).toMatchObject({ slug: "birch" });
  });

  it("can't be made for a product that doesn't exist", async () => {
    expect(await makeToken(database, { by, product: "oak" })).toBe("refused");
  });
});

describe("the settings of the metrics", () => {
  it("can change several at once, each with a line in the log", async () => {
    const changes = [
      { metric: "downloads", from: "required", to: "not applicable" },
      { metric: "languages", from: "required", to: "desired" },
      { metric: "releases", from: "required", to: "required" },
    ];
    expect(await changeSettings(database, { by, product, changes })).toBe("saved");
    expect(await set("downloads", "not applicable", "required")).toBe("saved");

    expect(await settingOf("downloads")).toBe("required");
    expect(await settingOf("languages")).toBe("desired");
    expect(await log()).toEqual([
      "adam@example.org changed the setting of the metric Downloads (downloads) of Maple (maple) from required to not applicable",
      "adam@example.org changed the setting of the metric Languages (languages) of Maple (maple) from required to desired",
      "adam@example.org changed the setting of the metric Downloads (downloads) of Maple (maple) from not applicable to required",
    ]);
  });

  it("change once per metric in a request, so that one request can't fill the log", async () => {
    const change = { metric: "downloads", from: "required", to: "desired" };

    const changes = [change, change];
    expect(await changeSettings(database, { by, product, changes })).toBe("refused");
    expect(await settingOf("downloads")).toBe("required");
    expect(await log()).toEqual([]);
  });

  it("are for one product", async () => {
    await set("downloads", "required", "desired");

    const birch = await page([administrator], "birch");
    expect(birch?.settings.every(({ setting }) => setting === "required")).toBe(true);
  });

  it("don't change when someone else changed one of them since", async () => {
    await set("downloads", "required", "desired");
    const changes = [
      { metric: "languages", from: "required", to: "desired" },
      { metric: "downloads", from: "required", to: "not applicable" },
    ];

    expect(await changeSettings(database, { by, product, changes })).toBe("changed since");

    expect(await settingOf("downloads")).toBe("desired");
    expect(await settingOf("languages")).toBe("required");
    expect(await log()).toHaveLength(1);
  });

  it("only count once when two people make the same change at the same moment", async () => {
    const outcomes = await Promise.all([
      set("downloads", "required", "desired"),
      set("downloads", "required", "desired"),
    ]);

    expect(outcomes).toEqual(["saved", "saved"]);
    expect(await log()).toHaveLength(1);
  });

  it("let one of two people win who change the same one at the same moment", async () => {
    const outcomes = await Promise.all([
      set("downloads", "required", "desired"),
      set("downloads", "required", "not applicable"),
    ]);

    expect(outcomes.toSorted()).toEqual(["changed since", "saved"]);
    expect(await log()).toHaveLength(1);
  });

  it.each([
    ["an unknown metric", "logins", "required", "desired"],
    ["an average, which nobody sends", "average_monthly_active_users", "required", "desired"],
    ["an unknown setting", "downloads", "required", "optional"],
    ["an unknown earlier setting", "downloads", "", "desired"],
  ])("refuse %s", async (_, metric, from, to) => {
    expect(await set(metric, from, to)).toBe("refused");
    expect(await log()).toEqual([]);
  });

  it("stay as they were when the log can't be written, like everything else", async () => {
    const { id, token } = await newToken();
    await database.query("alter table log add constraint broken check (false) not valid");
    try {
      await expect(set("downloads", "required", "desired")).rejects.toThrow("broken");
      await expect(makeToken(database, { by, product })).rejects.toThrow("broken");
      await expect(stopToken(database, { by, product, id })).rejects.toThrow("broken");
      await expect(renameProduct(database, { by, product, name: "Oak" })).rejects.toThrow("broken");
      await expect(addNewProduct(database, { by, slug: "oak", name: "Oak" })).rejects.toThrow();
    } finally {
      await database.query("alter table log drop constraint broken");
    }

    expect(await settingOf("downloads")).toBe("required");
    expect((await page())?.tokens).toHaveLength(1);
    expect(await checkToken(database, token)).toBeDefined();
    expect((await page())?.product.name).toBe("Maple");
    expect(await listProducts(database)).toHaveLength(2);
  });

  it.each([
    ["for the last quarter that ended", "month/2026-12", true],
    ["for the quarter before that", "day/2026-07-01", true],
    ["for an earlier quarter", "quarter/FY26Q3", false],
    ["for the quarter that still runs", "day/2027-01-04", false],
  ])("point out a metric that is not applicable but was sent %s", async (_, address, isSent) => {
    await send(address, { downloads: 0 });
    const isPointedOut = async () =>
      (await page())?.settings
        .filter(({ isSentAnyway }) => isSentAnyway)
        .map(({ metric }) => metric);
    expect(await isPointedOut()).toEqual([]);

    await set("downloads", "required", "not applicable");
    await set("releases", "required", "not applicable");

    expect(await isPointedOut()).toEqual(isSent ? ["downloads"] : []);
  });
});
