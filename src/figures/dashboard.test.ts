import { beforeEach, describe, expect, it } from "vitest";
import { atEveryMoment, testDatabase } from "@/database/testing";
import type { Role } from "@/people/permissions";
import { daysOf, monthsOf, moveQuarter, parsePeriod, type Period } from "@/periods/period";
import { addProduct, checkToken, createToken, listProducts } from "@/products/products";
import { loadDashboard } from "./dashboard";
import type { Figures } from "./figures";
import { storeFigures } from "./store";

const database = await testDatabase();
const approver: Role[] = [{ role: "approver" }];
const now = new Date("2027-01-10T12:00:00Z"); // In FY27Q2.

let maple: number;

beforeEach(async () => {
  await database.query("truncate products cascade");
  await addProduct(database, { slug: "maple", name: "Maple" });
  await addProduct(database, { slug: "birch", name: "Birch" });
  maple = (await listProducts(database)).find(({ slug }) => slug === "maple")?.id ?? 0;
});

function period(address: string): Period {
  const [kind = "", text = ""] = address.split("/");
  const read = parsePeriod(kind, text);
  if ("problem" in read) throw new Error(read.problem);
  return read.period;
}

async function send(when: string | Period, figures: Figures, product = "maple") {
  const token = await checkToken(database, (await createToken(database, product)).token);
  if (!token) throw new Error(`There is no token for ${product}.`);
  const sender = { productId: token.productId, tokenId: token.id };
  await storeFigures(database, sender, typeof when === "string" ? period(when) : when, figures);
}

const dashboard = (asked: Partial<Parameters<typeof loadDashboard>[1]> = {}) =>
  loadDashboard(database, { roles: approver, product: "maple", now, ...asked });

/** The first day and the value of each period in the chart. */
const values = async (asked: Parameters<typeof dashboard>[0]) =>
  (await dashboard(asked))?.periods.map(({ period, value }) => [period.firstDay, value]);

const approve = (level: "owner" | "department") =>
  database.query(
    "insert into approvals (submission_id, level) select max(id), $1 from submissions",
    [level],
  );

describe("who sees the dashboard of a product", () => {
  it.each(["owner", "member"] as const)("is the %s of it, and only that product", async (role) => {
    const roles: Role[] = [{ role, productId: maple }];

    const found = await dashboard({ roles });

    expect(found?.product.name).toBe("Maple");
    expect(found?.products.map(({ name }) => name)).toEqual(["Maple"]);
    expect(await dashboard({ roles, product: "birch" })).toBeUndefined();
  });

  it.each(["administrator", "approver"] as const)("is an %s, for every product", async (role) => {
    const found = await dashboard({ roles: [{ role }] });

    expect(found?.product.name).toBe("Maple");
    expect(found?.products.map(({ name }) => name)).toEqual(["Birch", "Maple"]);
  });

  it("is nobody else", async () => {
    expect(await dashboard({ roles: [] })).toBeUndefined();
  });
});

it.each([
  ["product", { product: "no-such-product" }],
  ["metric", { metric: "logins" }],
  ["empty metric", { metric: "" }],
  ["metric that every object has", { metric: "toString" }],
  ["choice of two metrics", { metric: ["downloads", "releases"] }],
  ["kind of period", { per: "weeks" }],
  ["choice of two kinds", { per: ["quarters", "months"] }],
  ["month of an average", { metric: "average_monthly_active_users", per: "months" }],
])("there is nothing for an unknown %s", async (_, asked) => {
  await send("quarter/FY27Q1", { downloads: 7 });

  expect(await dashboard(asked)).toBeUndefined();
});

describe("the quarters", () => {
  it("are what people see first, with how far each one is", async () => {
    await send("quarter/FY26Q2", { languages: 9 });
    await approve("owner");
    await approve("department");
    await send("quarter/FY26Q3", { languages: 10 });
    await approve("owner");
    await send("quarter/FY26Q4", { languages: 11 });
    await approve("owner");
    await send("quarter/FY26Q4", { languages: 12 });
    await send("quarter/FY27Q1", { languages: 13 });

    const found = await dashboard();

    expect(found?.per).toBe("quarters");
    expect(found?.periods.map(({ value, status }) => [value, status])).toEqual([
      [9, "department approved"],
      [10, "owner approved"],
      [12, "corrected"],
      [13, "draft"],
    ]);
  });

  it("have the figures of the review page, added up from months and days", async () => {
    await send("month/2026-10", { releases: 1, active_users: 40 });
    await send("month/2026-11", { releases: 2, active_users: 44 });
    await send("month/2026-12", { active_users: 45 });
    for (const day of daysOf(period("month/2026-12"))) await send(day, { releases: 1 });

    // December was sent without releases, so its days count.
    expect(await values({ metric: "releases" })).toEqual([["2026-10-01", 34]]);
    expect(await values({ metric: "average_monthly_active_users" })).toEqual([["2026-10-01", 43]]);
  });

  it("start at the first one with a figure, and keep a gap after that", async () => {
    await send("quarter/FY26Q1", { downloads: 7 });
    await send("quarter/FY26Q2", { languages: 0 });
    await send("quarter/FY26Q4", { languages: 11 });

    const found = await dashboard({ metric: "languages" });

    expect(found?.periods.map(({ value, status }) => [value, status])).toEqual([
      [0, "draft"],
      [undefined, "nothing received"],
      [11, "draft"],
      [undefined, "nothing received"],
    ]);
  });

  it("are the last eight, and the one that still runs only when it has a figure", async () => {
    for (let back = 1; back <= 9; back++) {
      await send(moveQuarter(period("quarter/FY27Q2"), -back), { languages: 100 - back });
    }
    const before = await values({});
    expect(before).toHaveLength(8);
    expect(before?.[0]).toEqual(["2025-01-01", 92]);
    expect(before?.at(-1)).toEqual(["2026-10-01", 99]);

    await send("quarter/FY27Q2", { languages: 100 });
    const after = await values({});
    expect(after).toHaveLength(8);
    expect(after?.at(-1)).toEqual(["2027-01-01", 100]);
  });

  it("have figures and a status from the same moment", async () => {
    await send("quarter/FY27Q1", { languages: 12 });

    await atEveryMoment(
      database,
      async () => {
        await send("quarter/FY27Q1", { languages: 13 });
        await approve("owner");
      },
      async (busy) => {
        await database.query("truncate submissions cascade");
        await send("quarter/FY27Q1", { languages: 12 });
        const found = await loadDashboard(busy, { roles: approver, product: "maple", now });
        expect([
          [12, "draft"],
          [13, "owner approved"],
        ]).toContainEqual([found?.periods[0]?.value, found?.periods[0]?.status]);
      },
    );
  });
});

describe("the months", () => {
  it("have no status", async () => {
    await send("month/2026-12", { active_users: 40 });

    expect((await dashboard({ per: "months" }))?.periods).toEqual([
      { period: period("month/2026-12"), value: 40 },
    ]);
  });

  it("add up from all of their days, but only for a metric that adds up", async () => {
    await send("month/2026-11", { downloads: 5, active_users: 40 });
    for (const day of daysOf(period("month/2026-12"))) {
      await send(day, { downloads: 2, active_users: 3 });
    }

    expect(await values({ metric: "downloads", per: "months" })).toEqual([
      ["2026-11-01", 5],
      ["2026-12-01", 62],
    ]);
    expect(await values({ metric: "active_users", per: "months" })).toEqual([
      ["2026-11-01", 40],
      ["2026-12-01", undefined],
    ]);
  });

  it("have a gap where days are missing or a month was not sent", async () => {
    await send("month/2026-09", { downloads: 5 });
    for (const day of daysOf(period("month/2026-10")).slice(1)) await send(day, { downloads: 2 });
    await send("month/2026-12", { downloads: 0 });

    expect(await values({ metric: "downloads", per: "months" })).toEqual([
      ["2026-09-01", 5],
      ["2026-10-01", undefined],
      ["2026-11-01", undefined],
      ["2026-12-01", 0],
    ]);
  });

  it("are the last 24, and the one that still runs only when it has a figure", async () => {
    const quarters = Array.from({ length: 9 }, (_, back) =>
      moveQuarter(period("quarter/FY27Q1"), -back),
    );
    for (const month of quarters.flatMap(monthsOf)) await send(month, { releases: 5 });
    const before = await values({ per: "months" });
    expect(before).toHaveLength(24);
    expect(before?.[0]).toEqual(["2025-01-01", 5]);
    expect(before?.at(-1)).toEqual(["2026-12-01", 5]);

    await send("month/2027-01", { releases: 100 });
    const after = await values({ per: "months" });
    expect(after).toHaveLength(24);
    expect(after?.at(-1)).toEqual(["2027-01-01", 100]);
  });
});

describe("the metrics to choose from", () => {
  const names = async (per: string) =>
    (await dashboard({ per }))?.metrics.map(({ metric }) => metric);

  it("are the ones with a figure for these periods", async () => {
    await send("quarter/FY27Q1", { languages: 12 });
    await send("month/2026-10", { active_projects: 3 });
    await send("quarter/FY27Q1", { downloads: 9 }, "birch");

    expect(await names("quarters")).toEqual(["languages"]);
    expect(await names("months")).toEqual(["active_projects"]);
  });

  it("have the average of the months only per quarter", async () => {
    for (const month of ["2026-10", "2026-11", "2026-12"]) {
      await send(`month/${month}`, { active_users: 40 });
    }

    expect(await names("quarters")).toEqual(["average_monthly_active_users"]);
    expect(await names("months")).toEqual(["active_users"]);
  });

  it("start with the first one that has a figure here", async () => {
    await send("quarter/FY27Q1", { languages: 12 });
    await send("month/2026-10", { active_projects: 3 });

    expect((await dashboard())?.metric).toBe("languages");
    expect((await dashboard({ per: "months" }))?.metric).toBe("active_projects");
  });

  it("include the one that was asked for, also when it has no figure here", async () => {
    await send("quarter/FY27Q1", { languages: 12 });

    const months = await dashboard({ metric: "languages", per: "months" });
    expect(months).toMatchObject({ metric: "languages", periods: [] });
    const other = await dashboard({ metric: "releases" });
    expect(other).toMatchObject({ metric: "releases", periods: [] });
    expect(other?.metrics.map(({ metric }) => metric)).toEqual(["languages", "releases"]);
  });

  it("are only active users for a product that never sent anything", async () => {
    expect(await dashboard()).toMatchObject({
      metric: "active_users",
      metrics: [{ metric: "active_users", name: "Active users" }],
      periods: [],
    });
  });

  it("say when a metric is not applicable but was sent", async () => {
    await send("quarter/FY27Q1", { languages: 12, downloads: 7 });
    await database.query("insert into metric_settings values ($1, 'downloads', 'not applicable')", [
      maple,
    ]);

    expect((await dashboard({ metric: "downloads" }))?.isNotApplicable).toBe(true);
    expect((await dashboard({ metric: "languages" }))?.isNotApplicable).toBe(false);
  });

  it("say so for the average too, when active users are not applicable", async () => {
    await database.query(
      "insert into metric_settings values ($1, 'active_users', 'not applicable')",
      [maple],
    );

    const average = await dashboard({ metric: "average_monthly_active_users" });
    expect(average?.isNotApplicable).toBe(true);
  });
});
