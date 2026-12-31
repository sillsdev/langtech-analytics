import { beforeEach, describe, expect, it } from "vitest";
import { testDatabase } from "@/database/testing";
import { addPerson, giveRole } from "@/people/people";
import type { Role } from "@/people/permissions";
import { parsePeriod, quarterName } from "@/periods/period";
import { addProduct, checkToken, createToken, listProducts } from "@/products/products";
import type { Figures } from "./figures";
import { loadOverview, loadReview } from "./review";
import { storeFigures } from "./store";

const database = await testDatabase();
const approver: Role[] = [{ role: "approver" }];
const now = new Date("2027-01-10T12:00:00Z");

let maple: number;

beforeEach(async () => {
  await database.query("truncate products, people cascade");
  await addProduct(database, { slug: "maple", name: "Maple" });
  await addProduct(database, { slug: "birch", name: "Birch" });
  maple = (await listProducts(database)).find(({ slug }) => slug === "maple")?.id ?? 0;
});

async function send(product: string, address: string, figures: Figures) {
  const [kind = "", text = ""] = address.split("/");
  const read = parsePeriod(kind, text);
  const token = await checkToken(database, (await createToken(database, product)).token);
  if ("problem" in read || !token) throw new Error(`Can't send ${address}.`);
  const sender = { productId: token.productId, tokenId: token.id };
  await storeFigures(database, sender, read.period, figures);
}

const review = (roles = approver, product = "maple", quarter = "FY27Q1") =>
  loadReview(database, { roles, product, quarter, now });

const setMetric = (metric: string, setting: string) =>
  database.query("insert into metric_settings values ($1, $2, $3)", [maple, metric, setting]);

async function row(name: string) {
  return (await review())?.rows.find((found) => found.name === name);
}

describe("who sees the figures of a product", () => {
  beforeEach(async () => {
    await send("maple", "quarter/FY27Q1", { languages: 12 });
  });

  it.each(["owner", "member"] as const)("is the %s of it", async (role) => {
    expect((await review([{ role, productId: maple }]))?.product.name).toBe("Maple");
  });

  it.each(["administrator", "approver"] as const)("is an %s", async (role) => {
    expect((await review([{ role }]))?.product.name).toBe("Maple");
  });

  it("is nobody else, and they can't tell a product they may not see from one that is not there", async () => {
    const other: Role[] = [{ role: "owner", productId: maple + 1 }];

    expect(await review([])).toBeUndefined();
    expect(await review(other)).toBeUndefined();
    expect(await review(approver, "no-such-product")).toBeUndefined();
  });
});

describe("the figures of a quarter", () => {
  it.each(["FY27Q5", "2026-10", "", "FY27Q3"])("don't exist for '%s'", async (quarter) => {
    expect(await review(approver, "maple", quarter)).toBeUndefined();
  });

  it("stand next to those of the quarter before", async () => {
    await send("maple", "quarter/FY26Q3", { languages: 10, releases: 5 });
    await send("maple", "quarter/FY26Q4", { languages: 11 });
    await send("maple", "quarter/FY27Q1", { languages: 12 });

    expect((await review())?.quarterBefore).toBe("FY26Q4");
    expect(await row("Languages")).toMatchObject({
      before: 11,
      figure: { value: 12, source: "API" },
    });
    expect((await row("Releases"))?.before).toBeUndefined();
  });

  it("are the ones that count now, for this product only", async () => {
    await send("maple", "month/2026-10", { new_projects: 100 });
    await send("maple", "month/2026-10", { new_projects: 3 });
    await send("maple", "month/2026-11", { new_projects: 5 });
    await send("maple", "month/2026-12", { new_projects: 4 });
    await send("birch", "month/2026-12", { new_projects: 50 });

    expect((await row("New projects"))?.figure.value).toBe(12);
  });

  it("count days up to the last one of the quarter", async () => {
    for (const month of ["month/2026-10", "month/2026-11"]) {
      await send("maple", month, { releases: 1 });
    }
    for (let day = 1; day <= 31; day++) {
      await send("maple", `day/2026-12-${String(day).padStart(2, "0")}`, { releases: 1 });
    }

    expect((await row("Releases"))?.figure.value).toBe(33);
  });

  it("say on which day they arrived, in UTC", async () => {
    await send("maple", "quarter/FY27Q1", { languages: 12 });
    await database.query("update submissions set received_at = '2027-01-05 20:00Z'");

    expect((await row("Languages"))?.figure.receivedOn).toBe("2027-01-05");
  });

  it("say when they did not come through the API", async () => {
    await send("maple", "quarter/FY27Q1", { languages: 12 });
    await database.query("update submissions set token_id = null");

    expect((await row("Languages"))?.figure.source).toBe("Other source");
  });
});

describe("a metric without a figure", () => {
  it("is missing, unless a setting says otherwise", async () => {
    await setMetric("languages", "desired");
    await setMetric("downloads", "not applicable");

    const found = await review();

    expect(found?.missing).toHaveLength(8);
    expect(found?.missing).toContain("Active users");
    expect(found?.notApplicable).toEqual([{ name: "Downloads", wasSent: false }]);
    expect(await row("Active users")).toMatchObject({ required: true });
    expect(await row("Languages")).toMatchObject({ required: false });
    expect(await row("Downloads")).toBeUndefined();
  });

  it("is not missing for a product because of the settings of another", async () => {
    await setMetric("downloads", "not applicable");

    expect((await review(approver, "birch"))?.notApplicable).toEqual([]);
  });
});

describe("a metric that is not applicable but was sent", () => {
  it("is shown with its setting", async () => {
    await setMetric("downloads", "not applicable");
    await send("maple", "quarter/FY27Q1", { downloads: 7 });

    expect(await row("Downloads")).toMatchObject({
      setting: "not applicable",
      figure: { value: 7 },
    });
    expect((await review())?.notApplicable).toEqual([]);
  });

  it("is pointed out when it gives no figure for the quarter", async () => {
    await setMetric("languages", "not applicable");
    await setMetric("downloads", "not applicable");
    await setMetric("releases", "not applicable");
    await send("maple", "month/2026-10", { languages: 7 });
    await send("maple", "day/2026-12-31", { downloads: 0 });
    await send("maple", "month/2026-09", { releases: 1 }); // In the quarter before.

    expect((await review())?.notApplicable).toEqual([
      { name: "Languages", wasSent: true },
      { name: "Downloads", wasSent: true },
      { name: "Releases", wasSent: false },
    ]);
  });
});

it("a quarter that still runs is marked", async () => {
  expect(await review(approver, "maple", "FY27Q2")).toMatchObject({ ended: false });
  expect(await review()).toMatchObject({ ended: true });
});

describe("the quarters to choose from", () => {
  it("go from the first one with figures up to the current one", async () => {
    await send("birch", "quarter/FY26Q1", { languages: 1 });
    await send("maple", "month/2026-06", { languages: 1 });

    expect((await review())?.quarters).toEqual(["FY27Q2", "FY27Q1", "FY26Q4", "FY26Q3"]);
  });

  it("are the last one that ended and the current one for a product that never sent anything", async () => {
    expect((await review())?.quarters).toEqual(["FY27Q2", "FY27Q1"]);
  });

  it("don't lead to a page from before the first figures", async () => {
    await send("maple", "quarter/FY26Q3", { languages: 1 });

    expect(await review(approver, "maple", "FY26Q3")).toBeDefined();
    expect(await review(approver, "maple", "FY26Q2")).toBeUndefined();
  });
});

it("the first quarter has none to compare with", async () => {
  await send("maple", "quarter/FY26Q4", { languages: 1 });

  expect((await review(approver, "maple", "FY26Q4"))?.quarterBefore).toBeUndefined();
  expect((await review())?.quarterBefore).toBe("FY26Q4");
});

describe("the average of monthly active users", () => {
  const name = "Average monthly active users";
  const sendMonths = async (...values: number[]) => {
    for (const [index, active_users] of values.entries()) {
      await send("maple", `month/2026-${String(10 + index)}`, { active_users });
    }
  };

  it("comes after active users", async () => {
    await sendMonths(40, 44, 42);

    const rows = (await review())?.rows;
    expect(rows?.slice(0, 2).map(({ name }) => name)).toEqual(["Active users", name]);
    expect(rows?.[1]?.figure.value).toBe(42);
  });

  it("is never a missing required figure", async () => {
    await sendMonths(40, 44);

    expect(await row(name)).toMatchObject({
      required: false,
      figure: { explanation: "December was not sent" },
    });
    expect((await review())?.missing).toHaveLength(10);
    const overview = await loadOverview(database, { roles: approver, quarter: "FY27Q1", now });
    expect(overview?.products.at(-1)).toMatchObject({ name: "Maple", required: 10, found: 0 });
  });

  it("is shown when it has a value, also when active users is not applicable", async () => {
    await setMetric("active_users", "not applicable");
    await sendMonths(40, 44);
    expect(await row(name)).toBeUndefined();
    expect((await review())?.notApplicable).toEqual([{ name: "Active users", wasSent: true }]);

    await sendMonths(40, 44, 42);
    expect(await row(name)).toMatchObject({ setting: "not applicable", figure: { value: 42 } });
  });
});

describe("the chart", () => {
  const charts = async () =>
    (await review())?.charts.map(({ metric, quarters }) => [
      metric,
      ...quarters.map(({ quarter, value }) => [quarterName(quarter), value]),
    ]);

  it("has the same figures as the table, for the last five quarters", async () => {
    for (const [index, quarter] of ["FY25Q4", "FY26Q1", "FY26Q2", "FY26Q3", "FY26Q4"].entries()) {
      await send("maple", `quarter/${quarter}`, { downloads: index });
    }
    for (const month of ["2026-10", "2026-11", "2026-12"]) {
      await send("maple", `month/${month}`, { downloads: 5 });
    }

    expect(await charts()).toEqual([
      ["downloads", ["FY26Q1", 1], ["FY26Q2", 2], ["FY26Q3", 3], ["FY26Q4", 4], ["FY27Q1", 15]],
    ]);
    expect((await row("Downloads"))?.figure.value).toBe(15);
  });

  it("starts with the first quarter that has figures, and keeps a gap after that", async () => {
    await send("maple", "month/2026-01", { downloads: 7 }); // Not enough for a figure of FY26Q2.
    await send("maple", "quarter/FY26Q3", { languages: 11 });
    await send("maple", "quarter/FY27Q1", { languages: 12, releases: 2 });

    expect(await charts()).toEqual([
      ["languages", ["FY26Q3", 11], ["FY26Q4", undefined], ["FY27Q1", 12]],
      ["releases", ["FY26Q3", undefined], ["FY26Q4", undefined], ["FY27Q1", 2]],
    ]);
  });

  it("starts with active users, and leaves out what is not applicable", async () => {
    await setMetric("downloads", "not applicable");
    await send("maple", "quarter/FY26Q3", { downloads: 7 });
    await send("maple", "quarter/FY26Q4", { releases: 1, active_users: 40 });

    expect(await charts()).toEqual([
      ["active_users", ["FY26Q4", 40], ["FY27Q1", undefined]],
      ["releases", ["FY26Q4", 1], ["FY27Q1", undefined]],
    ]);
  });

  it("is not there without figures", async () => {
    expect(await charts()).toEqual([]);
  });
});

describe("the overview of a quarter", () => {
  const overview = (roles = approver, quarter = "FY27Q1") =>
    loadOverview(database, { roles, quarter, now });

  it("counts the required figures that are there, for each product", async () => {
    await setMetric("languages", "desired");
    await setMetric("downloads", "not applicable");
    await send("maple", "quarter/FY27Q1", { languages: 12, downloads: 7, releases: 0 });
    await send("birch", "quarter/FY27Q1", { releases: 2, installs: 3 });

    expect((await overview())?.products).toMatchObject([
      { name: "Birch", required: 10, found: 2, status: "draft" },
      { name: "Maple", required: 8, found: 1, status: "draft" },
    ]);
  });

  it("leaves out a product in the quarters before its first figures", async () => {
    await send("maple", "quarter/FY26Q3", { languages: 1 });

    const earlier = await overview(approver, "FY26Q3");

    expect(earlier?.products.map(({ name }) => name)).toEqual(["Maple"]);
    expect(earlier?.quarters.at(-1)).toBe("FY26Q3");
    expect(await overview(approver, "FY26Q2")).toBeUndefined();
    expect((await overview())?.products).toHaveLength(2);
  });

  it("shows which products have nothing in this quarter", async () => {
    await send("maple", "quarter/FY26Q4", { releases: 2 });
    await send("birch", "week/2026-12-21", { releases: 2 }); // No figure of a quarter comes from a week.

    expect((await overview())?.products.map(({ status }) => status)).toEqual([
      "nothing received",
      "nothing received",
    ]);
  });

  it("names the owners of each product", async () => {
    for (const name of ["Zoe", "Ann"]) {
      const email = `${name.toLowerCase()}@example.org`;
      await addPerson(database, { by: "test", email, name });
      await giveRole(database, { by: "test", email, role: { role: "owner", productId: maple } });
    }
    await addPerson(database, { by: "test", email: "mia@example.org", name: "Mia" });
    await giveRole(database, {
      by: "test",
      email: "mia@example.org",
      role: { role: "member", productId: maple },
    });

    expect((await overview())?.products.map(({ owners }) => owners)).toEqual([[], ["Ann", "Zoe"]]);
    expect((await review())?.owners).toEqual(["Ann", "Zoe"]);
  });

  it("only has the products that someone may see", async () => {
    const member: Role[] = [{ role: "member", productId: maple }];

    expect((await overview(member))?.products.map(({ name }) => name)).toEqual(["Maple"]);
    expect((await overview([]))?.products).toEqual([]);
  });

  it.each(["FY27Q5", "FY27Q3", ""])("does not exist for '%s'", async (quarter) => {
    expect(await overview(approver, quarter)).toBeUndefined();
  });
});
