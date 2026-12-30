import { beforeEach, describe, expect, it } from "vitest";
import { testDatabase } from "@/database/testing";
import { addPerson, giveRole } from "@/people/people";
import type { Role } from "@/people/permissions";
import { parsePeriod } from "@/periods/period";
import { addProduct, checkToken, createToken, listProducts } from "@/products/products";
import type { Figures } from "./figures";
import { loadOverview, loadReview } from "./review";
import { storeFigures } from "./storage";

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
  const token = await checkToken(database, await createToken(database, product));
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
    expect(found?.notApplicable).toEqual(["Downloads"]);
    expect(await row("Active users")).toMatchObject({ required: true });
    expect(await row("Languages")).toMatchObject({ required: false });
    expect(await row("Downloads")).toBeUndefined();
  });

  it("is not missing for a product because of the settings of another", async () => {
    await setMetric("downloads", "not applicable");

    expect((await review(approver, "birch"))?.notApplicable).toEqual([]);
  });
});

it("a figure is shown when it was sent, also when it is not applicable", async () => {
  await setMetric("downloads", "not applicable");
  await send("maple", "quarter/FY27Q1", { downloads: 7 });

  expect((await row("Downloads"))?.figure.value).toBe(7);
  expect((await review())?.notApplicable).toEqual([]);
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

describe("the months", () => {
  it("of the quarter are shown for every metric that has one", async () => {
    await send("maple", "month/2026-10", { new_projects: 3, active_users: 40 });
    await send("maple", "month/2026-12", { new_projects: 4 });
    await send("maple", "month/2026-09", { releases: 1 });

    const shown = (await review())?.months.map(({ name, months }) => [
      name,
      ...months.map(({ value }) => value),
    ]);
    expect(shown).toEqual([
      ["Active users", 40, undefined, undefined],
      ["New projects", 3, undefined, 4],
    ]);
  });

  it("of five quarters are in a chart", async () => {
    await send("maple", "month/2025-10", { active_users: 30 });
    await send("maple", "month/2026-12", { active_users: 42 });

    const trend = (await review())?.charts[0]?.months;

    expect(trend).toHaveLength(15);
    expect(trend?.[0]).toMatchObject({ month: { firstDay: "2025-10-01" }, value: 30 });
    expect(trend?.[1]?.value).toBeUndefined();
    expect(trend?.at(-1)).toMatchObject({ month: { firstDay: "2026-12-01" }, value: 42 });
  });

  it("give a chart for each metric that has one, with active users first", async () => {
    await send("maple", "month/2026-02", { releases: 1 });
    await send("maple", "month/2026-12", { downloads: 7, active_users: 42 });
    await send("maple", "quarter/FY27Q1", { languages: 12 });

    expect((await review())?.charts.map(({ metric }) => metric)).toEqual([
      "active_users",
      "downloads",
      "releases",
    ]);
  });

  it("start with the first quarter that has figures", async () => {
    await send("maple", "month/2026-08", { active_users: 40 });

    expect((await review())?.charts[0]?.months.map(({ month }) => month.firstDay)).toEqual([
      "2026-07-01",
      "2026-08-01",
      "2026-09-01",
      "2026-10-01",
      "2026-11-01",
      "2026-12-01",
    ]);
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
