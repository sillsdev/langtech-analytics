import { beforeEach, describe, expect, it, vi } from "vitest";
import { testDatabase } from "@/database/testing";
import { addPerson, giveRole, takeRole } from "@/people/people";
import type { Role } from "@/people/permissions";
import { changeSettings, loadProduct } from "@/products/manage";
import { addProduct, createToken, listProducts } from "@/products/products";
import { loadDashboard } from "./dashboard";
import { getFigures, putFigures } from "./endpoint";
import { addMetric, changeMetric, loadDefinitions, loadMetric } from "./manage-metrics";
import { loadOverview, loadReview } from "./review";

const database = await testDatabase();
const administrator: Role = { role: "administrator" };
const approver: Role = { role: "approver" };
const now = new Date("2027-01-10T12:00:00Z"); // In FY27Q2.
const by = "adam@example.org";

let maple: number;
let birch: number;
const tokens = new Map<string, string>();

beforeEach(async () => {
  await database.query("truncate products, people, log cascade");
  await database.query("delete from metrics where added_at is not null");
  for (const [slug, name] of [
    ["maple", "Maple"],
    ["birch", "Birch"],
  ] as const) {
    await addProduct(database, { slug, name });
    tokens.set(slug, (await createToken(database, slug)).token);
  }
  const ids = new Map((await listProducts(database)).map(({ slug, id }) => [slug, id]));
  maple = ids.get("maple") ?? 0;
  birch = ids.get("birch") ?? 0;
  await addPerson(database, { by: "test", email: by, name: "Adam" });
  await giveRole(database, { by: "test", email: by, role: administrator });
  await database.query("truncate log");
});

const books = {
  apiName: "books",
  name: "Books",
  counts: "Books that were published.",
  about: "Projects",
  addsUp: "yes",
};

const add = (change: Partial<typeof books> = {}, product = "maple", who = by) =>
  addMetric(database, { by: who, product, ...books, ...change });

const idOf = async (apiName = "books", productId: number | null = maple) =>
  (
    await database.query<{ id: number }>(
      "select id from metrics where api_name = $1 and product_id is not distinct from $2",
      [apiName, productId],
    )
  ).rows[0]?.id ?? 0;

const change = async (to: Partial<typeof books>, id?: number, who = by) =>
  changeMetric(database, { by: who, id: id ?? (await idOf()), ...books, ...to });

const log = async () =>
  (await database.query<{ action: string }>("select action from log order by id")).rows.map(
    ({ action }) => action,
  );

/** When the metric was added, because that decides from which quarter it can be missing. */
const addedOn = (day: string) =>
  database.query("update metrics set added_at = $1 where added_at is not null", [day]);

async function put(path: string, metrics: Record<string, unknown>) {
  const [product = "", kind = "", period = ""] = path.split("/");
  const headers = { Authorization: `Bearer ${tokens.get(product) ?? ""}` };
  const body = JSON.stringify({ metrics });
  const request = new Request("https://analytics.example", { method: "PUT", headers, body });
  const response = await putFigures(request, { product, kind, period }, database, now);
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const review = (quarter = "FY27Q1", product = "maple", roles: Role[] = [approver]) =>
  loadReview(database, { roles, product, quarter, now });

const row = async (quarter?: string, name = "Books") =>
  (await review(quarter))?.rows.find((found) => found.name === name);

const dashboard = (asked: Partial<Parameters<typeof loadDashboard>[1]> = {}) =>
  loadDashboard(database, { roles: [approver], product: "maple", now, ...asked });

const set = (from: string, to: string, product = "maple", metric = "books") =>
  changeSettings(database, { by, product, changes: [{ metric, from, to }] });

const settingOf = async (product = "maple", metric = "books") =>
  (await loadProduct(database, { roles: [administrator], product, now }))?.settings.find(
    (found) => found.metric === metric,
  )?.setting;

const approve = (level: "owner" | "department") =>
  database.query(
    "insert into approvals (submission_id, level) select max(id), $1 from submissions",
    [level],
  );

/** Until something can't go on, because someone else holds a lock. */
const someoneWaits = () =>
  vi.waitFor(async () => {
    const { rowCount } = await database.query(
      "select from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
    );
    expect(rowCount).toBe(1);
  });

describe("who may do what", () => {
  it.each<[string, (id: number) => Role[], boolean]>([
    ["an administrator", () => [administrator], true],
    ["an approver", () => [approver], false],
    ["an owner", (productId) => [{ role: "owner", productId }], false],
    ["a member", (productId) => [{ role: "member", productId }], false],
    ["someone without a role", () => [], false],
  ])("%s adds and changes metrics: %s", async (_, rolesFor, may) => {
    await add();
    await takeRole(database, { by: "test", email: by, role: administrator });
    const roles = rolesFor(maple);
    for (const role of roles) await giveRole(database, { by: "test", email: by, role });
    await database.query("truncate log");

    expect(await add({ apiName: "drafts", name: "Drafts" })).toBe(may ? "saved" : "refused");
    expect(await change({ name: "Printed books" })).toBe(may ? "saved" : "refused");
    expect(await log()).toHaveLength(may ? 2 : 0);
    expect((await loadMetric(database, roles, await idOf())) !== undefined).toBe(may);
  });

  it("is decided again at the moment of storing", async () => {
    const holder = await database.connect();
    await holder.query("begin; lock table metrics in row share mode");

    const outcome = add();
    await someoneWaits();
    await takeRole(database, { by: "test", email: by, role: administrator });
    await holder.query("commit");
    holder.release();

    expect(await outcome).toBe("refused");
    expect(await idOf()).toBe(0);
  });
});

describe("someone who may not add metrics", () => {
  it("is refused before anything waits, so that nobody else is held up", async () => {
    await takeRole(database, { by: "test", email: by, role: administrator });
    await giveRole(database, { by: "test", email: by, role: approver });
    const holder = await database.connect();
    await holder.query("begin; lock table metrics in row share mode");
    try {
      // Waiting for the lock would end in an error.
      expect(await add()).toBe("refused");
    } finally {
      await holder.query("rollback");
      holder.release();
    }
  });
});

describe("the definitions", () => {
  const seen = async (roles: Role[]) =>
    (await loadDefinitions(database, roles))
      .filter(({ addedAt }) => addedAt)
      .map(({ name, product }) => [name, product?.name]);

  it("are the ones for all products and those of the products that someone may see", async () => {
    await add();
    await add({ name: "Printed books" }, "birch");
    await add({ apiName: "visits", name: "Visits" }, "");

    const all = [
      ["Visits", undefined],
      ["Books", "Maple"],
      ["Printed books", "Birch"],
    ];
    expect(await seen([administrator])).toEqual(all);
    expect(await seen([approver])).toEqual(all);
    expect(await seen([{ role: "owner", productId: maple }])).toEqual(all.slice(0, 2));
    expect(await seen([{ role: "member", productId: birch }])).toEqual([all[0], all[2]]);
    expect(await seen([])).toEqual([all[0]]);
  });

  it("start with the ten that were always there, and the average", async () => {
    await add({ apiName: "visits", name: "Visits" }, "");

    const names = (await loadDefinitions(database, [approver])).map(({ apiName }) => apiName);
    expect(names).toEqual([
      "active_users",
      "average_monthly_active_users",
      "active_projects",
      "new_projects",
      "user_countries",
      "languages",
      "downloads",
      "installs",
      "releases",
      "support_tickets",
      "community_topics",
      "visits",
    ]);
  });
});

describe("a new metric", () => {
  it("is in the log with everything about it", async () => {
    await add();
    await add({ apiName: "visits", name: "Visits", about: "Users", addsUp: "no" }, "");

    expect(await log()).toEqual([
      "added the metric Books (books) of Maple (maple): “Books that were published.”, about Projects, months add up: yes",
      "added the metric Visits (visits) for all products: “Books that were published.”, about Users, months add up: no",
    ]);
  });

  it("can have the same names for two products, which have nothing to do with each other", async () => {
    expect(await add()).toBe("saved");
    expect(await add({ counts: "Something else.", addsUp: "no" }, "birch")).toBe("saved");

    await put("maple/quarter/FY27Q1", { books: 7 });
    await put("birch/quarter/FY27Q1", { books: 3 });
    expect((await row())?.figure.value).toBe(7);
    expect((await review("FY27Q1", "birch"))?.rows.at(-1)?.figure.value).toBe(3);

    await set("desired", "required");
    expect(await settingOf("birch")).toBe("desired");
  });

  it.each([
    ["maple", "maple"],
    ["maple", ""],
    ["", "maple"],
    ["", ""],
  ])("can't have a name of a metric for '%s' when it is for '%s'", async (first, second) => {
    await add({}, first);
    expect(await add({ name: "Other" }, second)).toBe("name in the API taken");
    expect(await add({ apiName: "other", name: "BOOKS" }, second)).toBe("name taken");
    expect(await log()).toHaveLength(1);
  });

  it.each(["downloads", "average_monthly_active_users", "constructor"])(
    "can't be called %s in the API",
    async (apiName) => {
      expect(await add({ apiName })).toBe("name in the API taken");
      expect(await add({ apiName }, "")).toBe("name in the API taken");
    },
  );

  it.each(["Downloads", "average monthly active users"])("can't be called %s", async (name) => {
    expect(await add({ name })).toBe("name taken");
  });

  it("is added once when two people do it at the same moment", async () => {
    const outcomes = await Promise.all([add(), add({}, ""), add()]);

    expect(outcomes.toSorted()).toEqual([
      "name in the API taken",
      "name in the API taken",
      "saved",
    ]);
  });

  it.each([
    ["", "name in the API not allowed", { apiName: "" }],
    ["Books", "name in the API not allowed", { apiName: "Books" }],
    ["a hyphen", "name in the API not allowed", { apiName: "new-books" }],
    ["a digit first", "name in the API not allowed", { apiName: "2books" }],
    ["__proto__", "name in the API not allowed", { apiName: "__proto__" }],
    ["a long name in the API", "name in the API not allowed", { apiName: "a".repeat(51) }],
    ["no name", "name not allowed", { name: "  " }],
    ["a name on two lines", "name not allowed", { name: "Books\nadded" }],
    ["a long name", "name not allowed", { name: "a".repeat(101) }],
    ["no explanation", "text not allowed", { counts: "" }],
    ["an explanation on two lines", "text not allowed", { counts: "a\nb" }],
    ["a long explanation", "text not allowed", { counts: "a".repeat(501) }],
    ["something else that it is about", "refused", { about: "People" }],
    ["an unknown answer about months", "refused", { addsUp: "maybe" }],
  ])("is refused with %s: %s", async (_, outcome, wrong) => {
    expect(await add(wrong)).toBe(outcome);
    expect(await log()).toEqual([]);
    await add();
    expect(await change(wrong)).toBe(outcome);
    expect(await log()).toHaveLength(1);
  });

  it("is refused for a product that doesn't exist", async () => {
    expect(await add({}, "oak")).toBe("refused");
  });
});

describe("changing a metric", () => {
  it("is in the log with the old and the new text, a line for each", async () => {
    await add();
    await database.query("truncate log");
    const to = {
      apiName: "printed_books",
      name: "Printed books",
      counts: "Printed.",
      about: "Product",
      addsUp: "no",
    };

    expect(await change(to)).toBe("saved");
    expect(await change(to, await idOf("printed_books"))).toBe("saved");

    expect(await log()).toEqual([
      "changed the name in the API of the metric Books (books) of Maple (maple) from “books” to “printed_books”",
      "changed the name of the metric Books (books) of Maple (maple) from “Books” to “Printed books”",
      "changed what it counts of the metric Books (books) of Maple (maple) from “Books that were published.” to “Printed.”",
      "changed what it is about of the metric Books (books) of Maple (maple) from “Projects” to “Product”",
      "changed whether months add up of the metric Books (books) of Maple (maple) from “yes” to “no”",
    ]);
  });

  it("keeps its setting, also with another name in the API", async () => {
    await add();
    await add({}, "birch");
    await set("desired", "not applicable");
    await set("desired", "not applicable", "birch");

    await change({ apiName: "printed_books" });

    expect(await settingOf("maple", "printed_books")).toBe("not applicable");
    expect(await settingOf("birch", "books")).toBe("not applicable");
  });

  it.each([
    ["maple", { apiName: "printed_books" }],
    ["maple", { addsUp: "no" }],
    ["", { apiName: "printed_books" }],
    ["", { addsUp: "no" }],
  ])("for '%s' to %j is refused once figures came in", async (product, to) => {
    await add({}, product);
    const id = await idOf("books", product ? maple : null);
    expect((await loadMetric(database, [administrator], id))?.hasFigures).toBe(false);
    await put("maple/day/2026-10-01", { books: 0 });
    await put("maple/day/2026-10-01", { downloads: 1 }); // The earlier figure is still kept.
    await database.query("truncate log");

    expect((await loadMetric(database, [administrator], id))?.hasFigures).toBe(true);
    expect(await change({ ...to, name: "Printed books" }, id)).toBe("has figures");
    expect(await log()).toEqual([]);

    expect(await change({ name: "Printed", counts: "New.", about: "Users" }, id)).toBe("saved");
    expect(await log()).toHaveLength(3);
  });

  it("is not stopped by figures of another product with the same name in the API", async () => {
    await add();
    await add({}, "birch");
    await put("birch/quarter/FY27Q1", { books: 3 });

    expect(await change({ apiName: "printed_books", addsUp: "no" })).toBe("saved");
  });

  it("can't give it a name that is in use", async () => {
    await add();
    await add({ apiName: "drafts", name: "Drafts" });

    expect(await change({ apiName: "drafts" })).toBe("name in the API taken");
    expect(await change({ apiName: "downloads" })).toBe("name in the API taken");
    expect(await change({ name: "drafts" })).toBe("name taken");
  });

  it("is not possible for the ten that were always there, or one that doesn't exist", async () => {
    const downloads = await idOf("downloads", null);

    expect(downloads).toBeGreaterThan(0);
    for (const id of [downloads, NaN, -1, 1.5, 2 ** 40]) {
      expect(await change({}, id)).toBe("refused");
      expect(await loadMetric(database, [administrator], id)).toBeUndefined();
    }
  });

  it("waits for figures that are being stored, and then refuses", async () => {
    await add();
    const id = await idOf();
    const outcomes = await Promise.all([
      put("maple/quarter/FY27Q1", { books: 7 }),
      change({ apiName: "printed_books" }, id),
    ]);

    const [sent, changed] = outcomes;
    // Whichever came first, there is never a figure for a name that no longer exists.
    expect([
      [200, "has figures"],
      [422, "saved"],
    ]).toContainEqual([sent.status, changed]);
  });
});

describe("sending figures", () => {
  it("accepts the metrics for all products and those of the product itself", async () => {
    await add();
    await add({ apiName: "visits", name: "Visits" }, "");

    const metrics = { books: 7, visits: 3, downloads: 1 };
    expect(await put("maple/quarter/FY27Q1", metrics)).toMatchObject({
      status: 200,
      body: { metrics },
    });
    expect((await put("birch/quarter/FY27Q1", { visits: 3 })).status).toBe(200);
  });

  it("gives the same answer for a metric of another product as for one that doesn't exist", async () => {
    const before = await put("birch/quarter/FY27Q1", { books: 7 });
    await add();
    const after = await put("birch/quarter/FY27Q1", { books: 7 });

    expect(before.status).toBe(422);
    expect(after).toEqual(before);
    expect((await database.query("select from submissions")).rowCount).toBe(0);
  });

  it("refuses names that would get lost in JavaScript", async () => {
    const headers = { Authorization: `Bearer ${tokens.get("maple") ?? ""}` };
    const body = '{ "metrics": { "downloads": 1, "__proto__": 2 } }';
    const request = new Request("https://analytics.example", { method: "PUT", headers, body });
    const address = { product: "maple", kind: "quarter", period: "FY27Q1" };

    expect((await putFigures(request, address, database, now)).status).toBe(422);
  });

  it("reads them back", async () => {
    await add();
    await put("maple/quarter/FY27Q1", { books: 7 });
    const headers = { Authorization: `Bearer ${tokens.get("maple") ?? ""}` };
    const address = { product: "maple", kind: "quarter", period: "FY27Q1" };

    const response = await getFigures(
      new Request("https://analytics.example", { headers }),
      address,
      database,
    );
    expect(await response.json()).toMatchObject({ metrics: { books: 7 } });
  });
});

describe("the setting of a new metric", () => {
  it("starts as desired for every product, also one that is added later", async () => {
    await add({}, "");
    await addProduct(database, { slug: "oak", name: "Oak" });

    for (const product of ["maple", "birch", "oak"]) {
      expect(await settingOf(product)).toBe("desired");
      expect(await settingOf(product, "downloads")).toBe("required");
    }
  });

  it("can change to every other one and back", async () => {
    await add();

    expect(await set("desired", "required")).toBe("saved");
    expect(await settingOf()).toBe("required");
    expect(await set("required", "not applicable")).toBe("saved");
    expect(await settingOf()).toBe("not applicable");
    expect(await set("not applicable", "desired")).toBe("saved");
    expect(await settingOf()).toBe("desired");
  });

  it("can't be changed for another product", async () => {
    await add();
    expect(await set("desired", "required", "birch")).toBe("refused");
  });

  it("is never stored for a name in the API that is changing at that moment", async () => {
    await add();
    const holder = await database.connect();
    await holder.query("begin; lock table metrics in exclusive mode");
    await holder.query("update metrics set api_name = 'printed_books' where api_name = 'books'");

    const outcome = set("desired", "required");
    await someoneWaits();
    await holder.query("commit");
    holder.release();

    expect(await outcome).toBe("refused");
    expect((await database.query("select from metric_settings")).rowCount).toBe(0);
  });
});

describe("a quarter", () => {
  const isMissing = async (quarter: string) => (await review(quarter))?.missing.includes("Books");
  const requiredIn = async (quarter: string) =>
    (await loadOverview(database, { roles: [approver], quarter, now }))?.products.find(
      ({ slug }) => slug === "maple",
    )?.required;

  it("that ended before the metric was added never misses it", async () => {
    await put("maple/quarter/FY26Q4", { downloads: 1 });
    await add({}, "");
    await addedOn("2026-10-01T00:00:00Z"); // The first moment after FY26Q4.
    expect(await isMissing("FY27Q1")).toBe(false);

    await set("desired", "required");

    expect(await isMissing("FY26Q4")).toBe(false);
    expect(await isMissing("FY27Q1")).toBe(true);
    expect(await requiredIn("FY26Q4")).toBe(10);
    expect(await requiredIn("FY27Q1")).toBe(11);
  });

  it("that ran when the metric was added can miss it", async () => {
    await put("maple/quarter/FY26Q4", { downloads: 1 });
    await add();
    await addedOn("2026-09-30T23:59:59Z");
    await set("desired", "required");

    expect(await isMissing("FY26Q4")).toBe(true);
  });

  it("keeps its approval when a metric is added, also when it is required", async () => {
    await put("maple/quarter/FY26Q4", { downloads: 1 });
    await approve("owner");
    await approve("department");
    await put("maple/quarter/FY27Q1", { downloads: 1 });
    await approve("owner");

    await add();
    await addedOn("2026-01-01T00:00:00Z");
    await set("desired", "required");

    expect((await review("FY26Q4"))?.approval.status).toBe("department approved");
    expect((await review("FY27Q1"))?.approval.status).toBe("owner approved");
  });

  it("treats a figure of the metric like any other: a draft again, and final is final", async () => {
    await add();
    await put("maple/quarter/FY27Q1", { downloads: 1 });
    await approve("owner");

    await put("maple/quarter/FY27Q1", { downloads: 1, books: 7 });
    expect((await review())?.approval).toMatchObject({
      status: "corrected",
      changes: [{ name: "Books", after: 7 }],
    });

    await approve("owner");
    await approve("department");
    expect((await put("maple/quarter/FY27Q1", { downloads: 1, books: 8 })).status).toBe(409);
  });

  it("is only compared with other products by metrics for all products", async () => {
    await add();
    await set("desired", "required");
    await put("maple/quarter/FY27Q1", { books: 7, downloads: 1 });

    const products = (await loadOverview(database, { roles: [approver], quarter: "FY27Q1", now }))
      ?.products;
    expect(products?.find(({ slug }) => slug === "maple")).toMatchObject({
      required: 10,
      found: 1,
    });
  });
});

describe("the review page and the dashboard", () => {
  const months = { "2026-10": 1, "2026-11": 2, "2026-12": 3 };
  const sendMonths = async () => {
    for (const [month, books] of Object.entries(months)) {
      await put(`maple/month/${month}`, { books });
    }
  };

  it.each([
    ["yes", 6],
    ["no", undefined],
  ])("add up the months of a metric: %s", async (addsUp, value) => {
    await add({ addsUp });
    await sendMonths();

    expect((await row())?.figure.value).toBe(value);
    const perQuarter = await dashboard({ metric: "books" });
    expect(perQuarter?.periods.map(({ value }) => value)).toEqual(value ? [value] : []);
    const perMonth = await dashboard({ metric: "books", per: "months" });
    expect(perMonth?.periods.map(({ value }) => value)).toEqual([1, 2, 3]);
  });

  it("have the metrics of the product itself last, and say so", async () => {
    await add();
    await add({ apiName: "visits", name: "Visits" }, "");
    await put("maple/quarter/FY27Q1", { books: 7, visits: 2, downloads: 1 });

    const rows = (await review())?.rows.slice(-3).map(({ name, isOwn }) => [name, isOwn]);
    expect(rows).toEqual([
      ["Community topics", false],
      ["Visits", false],
      ["Books", true],
    ]);
    const shown = [
      ["Downloads", false],
      ["Visits", false],
      ["Books", true],
    ];
    expect((await review())?.charts.map(({ name, isOwn }) => [name, isOwn])).toEqual(shown);
    expect((await dashboard())?.metrics.map(({ name, isOwn }) => [name, isOwn])).toEqual(shown);
    expect((await dashboard({ metric: "books" }))?.isOwn).toBe(true);
  });

  it("know nothing of a metric of another product", async () => {
    await add();
    const owner: Role[] = [{ role: "owner", productId: birch }];

    expect((await review("FY27Q1", "birch"))?.rows.map(({ name }) => name)).not.toContain("Books");
    expect(await dashboard({ product: "birch", metric: "books" })).toBeUndefined();
    expect(await dashboard({ product: "birch", metric: "books", roles: owner })).toBeUndefined();
    expect(await dashboard({ metric: "books", roles: owner })).toBeUndefined();
  });
});
