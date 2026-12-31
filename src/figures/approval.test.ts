import { beforeEach, describe, expect, it, vi } from "vitest";
import { atEveryMoment, testDatabase } from "@/database/testing";
import type { Role } from "@/people/permissions";
import { daysOf, parsePeriod, periodAddress, type Period } from "@/periods/period";
import { addProduct, checkToken, createToken, listProducts } from "@/products/products";
import { isLate, reviewUntil } from "./approval";
import { approveAsDepartment, approveAsOwner, reopen } from "./approve";
import type { Figures } from "./figures";
import { loadOverview, loadReview } from "./review";
import { storeFigures } from "./store";

const database = await testDatabase();
const approver: Role[] = [{ role: "approver" }];
const staff: Role[] = [];
const now = new Date("2027-01-10T12:00:00Z");

let maple: number;

beforeEach(async () => {
  await database.query("truncate products, log cascade");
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

async function senderFor(product: string) {
  const token = await checkToken(database, (await createToken(database, product)).token);
  if (!token) throw new Error("The token is not valid.");
  const sender = { productId: token.productId, tokenId: token.id };
  return (address: string, figures: Figures) =>
    storeFigures(database, sender, period(address), figures);
}

const send = async (product: string, address: string, figures: Figures) =>
  (await senderFor(product))(address, figures);

/** A quarter whose figures come from the quarter itself, from months and from days. */
async function sendMixedQuarter() {
  await send("maple", "quarter/FY27Q1", { languages: 12 });
  await send("maple", "month/2026-10", { new_projects: 3, active_users: 40 });
  await send("maple", "month/2026-11", { new_projects: 5, active_users: 44 });
  for (const day of daysOf(period("month/2026-12"))) {
    await send("maple", periodAddress(day), { new_projects: 1 });
  }
}

/** Stores figures without the check of the API, such as someone could do in the database itself. */
async function storeUnchecked(address: string, figures: Figures) {
  const { kind, firstDay } = period(address);
  await database.query(
    `with submission as (
      insert into submissions (product_id, period_kind, period_first_day) values ($1, $2, $3)
      returning id
    )
    insert into figures (submission_id, metric, value)
    select submission.id, key, value::bigint from submission, json_each_text($4)`,
    [maple, kind, firstDay, JSON.stringify(figures)],
  );
}

const asked = { roles: approver, product: "maple", quarter: "FY27Q1", now };

const review = (roles = approver, product = "maple", quarter = "FY27Q1") =>
  loadReview(database, { ...asked, roles, product, quarter });

/** Gives someone these roles and no others. Not with giveRole, because that writes in the log. */
async function setRoles(email: string, roles: Role[]) {
  await database.query("insert into people (email, name) values ($1, $1) on conflict do nothing", [
    email,
  ]);
  await database.query(
    "delete from roles where person_id = (select id from people where email = $1)",
    [email],
  );
  for (const role of roles) {
    await database.query(
      `insert into roles (person_id, role, product_id)
      select id, $2, $3 from people where email = $1`,
      [email, role.role, "productId" in role ? role.productId : null],
    );
  }
}

/** An approval of what the page shows now. */
const asShown = async () => ({
  ...asked,
  upTo: (await review())?.approval.newestId ?? 0,
});

/** Approves as owner what the page shows now, unless the test says otherwise. */
async function approve(change: Partial<Parameters<typeof approveAsOwner>[1]> = {}) {
  const shown = { ...(await asShown()), by: "owen@example.org", acceptsMissing: true };
  const approval = { ...shown, ...change };
  await setRoles(approval.by, approval.roles);
  return approveAsOwner(database, approval);
}

/** The same for the department. */
async function approveForDepartment(
  change: Partial<Parameters<typeof approveAsDepartment>[1]> = {},
) {
  const approval = { ...(await asShown()), by: "petra@example.org", ...change };
  await setRoles(approval.by, approval.roles);
  return approveAsDepartment(database, approval);
}

/** Reopens as approver the quarter that the page shows now, unless the test says otherwise. */
async function reopenQuarter(change: Partial<Parameters<typeof reopen>[1]> = {}) {
  const finalSince = (await review())?.approval.finalSince ?? "";
  const request = { ...asked, by: "petra@example.org", finalSince, reason: "A mistake", ...change };
  await setRoles(request.by, request.roles);
  return reopen(database, request);
}

const status = async () => (await review())?.approval.status;

/** Waits until so many queries wait for a lock. */
const waiting = (count: number) =>
  vi.waitFor(async () => {
    const { rowCount } = await database.query(
      `select from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`,
    );
    expect(rowCount).toBe(count);
  });

/** Makes everything that decides about Maple wait, until the function that it returns is called. */
async function holdMaple() {
  const holder = await database.connect();
  await holder.query("begin");
  await holder.query("select from products where id = $1 for update", [maple]);
  return async () => {
    await holder.query("commit");
    holder.release();
  };
}

const log = async () =>
  (await database.query<{ by: string; action: string }>("select by, action from log")).rows;

describe("approving a quarter", () => {
  beforeEach(async () => {
    await send("maple", "quarter/FY27Q1", { languages: 12 });
  });

  it("makes its figures approved, and writes down who did it", async () => {
    expect((await review())?.approval.status).toBe("draft");
    expect(await approve()).toBe("approved");

    expect((await review())?.approval.status).toBe("owner approved");
    expect(await log()).toEqual([
      {
        by: "owen@example.org",
        action:
          "gave the owner approval for FY27Q1 of Maple (maple), with 9 required figures missing",
      },
    ]);
  });

  it("is for owners and approvers", async () => {
    for (const roles of [
      staff,
      [{ role: "administrator" }],
      [{ role: "member", productId: maple }],
      [{ role: "owner", productId: maple + 1 }],
    ] satisfies Role[][]) {
      expect(await approve({ roles })).toBe("refused");
      expect(await approve({ roles, acceptsMissing: false })).toBe("refused");
    }
    expect((await review())?.approval.status).toBe("draft");
    expect(await log()).toEqual([]);

    expect(await approve({ roles: [{ role: "owner", productId: maple }] })).toBe("approved");
  });

  it("asks to accept that required figures are missing", async () => {
    expect(await approve({ acceptsMissing: false })).toBe("figures missing");
    expect((await review())?.approval.status).toBe("draft");
  });

  it("needs no question when nothing is missing", async () => {
    await database.query(
      `insert into metric_settings
      select $1, metric, 'desired' from unnest($2::text[]) as metric`,
      [
        maple,
        [
          "active_users",
          "active_projects",
          "new_projects",
          "user_countries",
          "downloads",
          "installs",
          "releases",
          "support_tickets",
          "community_topics",
        ],
      ],
    );

    expect(await approve({ acceptsMissing: false })).toBe("approved");
    expect((await log())[0]?.action).toBe("gave the owner approval for FY27Q1 of Maple (maple)");
  });

  it("is only for the figures that someone saw", async () => {
    const upTo = (await review())?.approval.newestId ?? 0;
    await send("maple", "quarter/FY27Q1", { languages: 13 });

    expect(await approve({ upTo })).toBe("figures changed");
    expect((await review())?.approval.status).toBe("draft");
  });

  const languagesOn = (page: Awaited<ReturnType<typeof review>>) =>
    page?.rows.find(({ name }) => name === "Languages")?.figure.value;

  it("never covers figures that arrived while the page was loading", async () => {
    let languages = 12;
    const arrive = () => send("maple", "quarter/FY27Q1", { languages: ++languages });
    await atEveryMoment(database, arrive, async (busy) => {
      const shown = await loadReview(busy, asked);

      if (languagesOn(shown) === languages) return;
      expect(await approve({ upTo: shown?.approval.newestId ?? 0 })).toBe("figures changed");
    });
  });

  it("never covers other figures than the page showed, also when a change is undone", async () => {
    const arrive = () => send("maple", "quarter/FY27Q1", { languages: 99 });
    await atEveryMoment(database, arrive, async (busy) => {
      const shown = await loadReview(busy, asked);
      await send("maple", "quarter/FY27Q1", { languages: 12 });

      expect(await approve({ upTo: shown?.approval.newestId ?? 0 })).toBe(
        languagesOn(shown) === 12 ? "approved" : "figures changed",
      );
      await database.query("truncate approvals");
    });
  });

  it("still counts when something arrived that changes no figure of the quarter", async () => {
    const upTo = (await review())?.approval.newestId ?? 0;
    await send("maple", "week/2026-12-21", { languages: 13 });
    await send("maple", "month/2026-10", { languages: 13 });

    expect(await approve({ upTo })).toBe("approved");
    expect(await approveForDepartment({ upTo })).toBe("approved");
    expect(await status()).toBe("department approved");
  });

  it.each([NaN, -1, 0, 1.5, 2 ** 31, Infinity])(
    "is not possible for figures that nobody can have seen: %s",
    async (upTo) => {
      expect(await approve({ upTo })).toBe("figures changed");
      expect(await status()).toBe("draft");
    },
  );

  it("changes nothing the second time", async () => {
    await approve();

    expect(await approve()).toBe("approved");
    expect(await log()).toHaveLength(1);
  });

  it.each([
    ["a quarter that still runs", { quarter: "FY27Q2" }],
    ["a quarter that does not exist", { quarter: "FY27Q5" }],
    ["a product that does not exist", { product: "oak" }],
    ["a product without figures", { product: "birch" }],
  ])("is not possible for %s", async (_, change) => {
    await send("maple", "day/2027-01-04", { releases: 1 }); // In FY27Q2.
    expect(await approve(change)).toBe("refused");
    expect(await log()).toEqual([]);
  });
});

describe("a correction after approval", () => {
  beforeEach(async () => {
    await send("maple", "quarter/FY27Q1", { languages: 12, releases: 2 });
    await approve();
  });

  it("makes the quarter a draft again, and shows what changed", async () => {
    await send("maple", "quarter/FY27Q1", { languages: 13, releases: 2, installs: 5 });

    expect((await review())?.approval).toMatchObject({
      status: "corrected",
      changes: [
        { name: "Languages", before: 12, after: 13 },
        { name: "Installs", before: undefined, after: 5 },
      ],
    });
  });

  it("does not touch another quarter or product", async () => {
    await send("maple", "quarter/FY26Q4", { languages: 9 });
    // This week starts in the quarter, but ends in the next one.
    await send("maple", "week/2026-12-28", { languages: 9 });
    await send("birch", "quarter/FY27Q1", { languages: 9 });

    expect((await review())?.approval.status).toBe("owner approved");
  });

  it("is over after approving again", async () => {
    await send("maple", "quarter/FY27Q1", { languages: 13 });
    await approve();

    expect((await review())?.approval.status).toBe("owner approved");
  });

  it("is not one when the same figures arrive again", async () => {
    await send("maple", "quarter/FY27Q1", { languages: 12, releases: 2 });

    expect((await review())?.approval.status).toBe("owner approved");
  });
});

describe("an approval covers the figures of the quarter", () => {
  beforeEach(async () => {
    await sendMixedQuarter();
    await approve();
  });

  it.each<[string, string, Figures]>([
    ["a week", "week/2026-12-21", { new_projects: 9 }],
    ["a day of a month that was sent itself", "day/2026-10-15", { new_projects: 9 }],
    ["a month of a figure that can't be added up", "month/2026-12", { languages: 9 }],
    [
      "the same total for the quarter itself",
      "quarter/FY27Q1",
      { languages: 12, new_projects: 39 },
    ],
  ])("so %s leaves it alone", async (_, address, figures) => {
    await send("maple", address, figures);

    expect((await review())?.approval).toMatchObject({
      status: "owner approved",
      changes: [],
    });
  });

  it.each<[string, string, Figures, string[]]>([
    ["a day", "day/2026-12-31", { new_projects: 2 }, ["New projects"]],
    ["a month", "month/2026-10", { new_projects: 4, active_users: 40 }, ["New projects"]],
    [
      "the last month of an average",
      "month/2026-12",
      { active_users: 42 },
      ["Average monthly active users"],
    ],
    [
      "a figure that is gone and a new one",
      "quarter/FY27Q1",
      { releases: 2 },
      ["Languages", "Releases"],
    ],
  ])("so %s that changes one ends it", async (_, address, figures, changed) => {
    await send("maple", address, figures);

    const approval = (await review())?.approval;
    expect(approval?.status).toBe("corrected");
    expect(approval?.changes.map(({ name }) => name)).toEqual(changed);
  });

  it("so changing a setting neither ends it nor adds a figure to it", async () => {
    const setting = (value: string) =>
      database.query("insert into metric_settings values ($1, 'active_users', $2)", [maple, value]);
    const values = async () =>
      (await review())?.rows.flatMap(({ name, figure }) =>
        figure.value === undefined ? [] : [[name, figure.value]],
      );
    await setting("not applicable");
    await send("maple", "month/2026-12", { active_users: 42 });
    await approve();
    await approveForDepartment();
    const approved = await values();

    await database.query("truncate metric_settings");

    expect(await status()).toBe("department approved");
    expect(await values()).toEqual(approved);
    expect(approved).toContainEqual(["Average monthly active users", 42]);
  });

  it("so it still counts when other months give the same total", async () => {
    await send("maple", "month/2026-10", { new_projects: 4, active_users: 40 });
    expect(await status()).toBe("corrected");
    await send("maple", "month/2026-11", { new_projects: 4, active_users: 44 });

    expect(await status()).toBe("owner approved");
  });
});

describe("the approval of the department", () => {
  beforeEach(async () => {
    await send("maple", "quarter/FY27Q1", { languages: 12 });
  });

  it("comes after the one of the owner, and is written down", async () => {
    expect(await approveForDepartment()).toBe("figures changed");
    expect(await status()).toBe("draft");

    await approve();
    expect(await approveForDepartment()).toBe("approved");

    expect(await status()).toBe("department approved");
    expect((await log()).at(-1)).toEqual({
      by: "petra@example.org",
      action:
        "gave the department approval for FY27Q1 of Maple (maple), with 9 required figures missing",
    });
  });

  it("is only for approvers", async () => {
    await approve();
    for (const roles of [
      staff,
      [{ role: "administrator" }],
      [{ role: "member", productId: maple }],
      [{ role: "owner", productId: maple }],
    ] satisfies Role[][]) {
      expect((await review(roles))?.approval.mayApproveAsDepartment ?? false).toBe(false);
      expect(await approveForDepartment({ roles })).toBe("refused");
    }
    expect(await status()).toBe("owner approved");
  });

  it("is only for the figures that someone saw", async () => {
    await approve();
    const upTo = (await review())?.approval.newestId ?? 0;
    await send("maple", "quarter/FY27Q1", { languages: 13 });
    await approve();

    expect(await approveForDepartment({ upTo })).toBe("figures changed");
    expect(await status()).toBe("owner approved");
  });

  it("changes nothing the second time, also when the owner approves again", async () => {
    await approve();
    await approveForDepartment();

    expect(await approveForDepartment()).toBe("approved");
    expect(await approve()).toBe("approved");
    expect(await status()).toBe("department approved");
    expect(await log()).toHaveLength(2);
  });

  it("ends when figures change in another way than through the API, until both approve again", async () => {
    await approve();
    await approveForDepartment();
    await storeUnchecked("quarter/FY27Q1", { languages: 13 });
    expect(await status()).toBe("corrected");
    expect(await approveForDepartment()).toBe("figures changed");

    await approve();
    expect(await status()).toBe("owner approved");
  });

  it("does not count for another quarter or product", async () => {
    await send("maple", "quarter/FY26Q4", { languages: 11 });
    await send("birch", "quarter/FY27Q1", { languages: 9 });
    const quarterBefore = async () => (await review(approver, "maple", "FY26Q4"))?.approval;
    const birch = async () => (await review(approver, "birch"))?.approval;
    await approve({ quarter: "FY26Q4", upTo: (await quarterBefore())?.newestId ?? 0 });
    await approve({ product: "birch", upTo: (await birch())?.newestId ?? 0 });
    await approve();
    await approveForDepartment();

    expect((await quarterBefore())?.status).toBe("owner approved");
    expect((await birch())?.status).toBe("owner approved");
  });
});

describe("a final quarter", () => {
  beforeEach(async () => {
    await sendMixedQuarter();
    await approve();
    await approveForDepartment();
  });

  const submissions = async () => (await database.query("select from submissions")).rowCount;

  it.each<[string, string, Figures]>([
    ["another value for the quarter", "quarter/FY27Q1", { languages: 13 }],
    ["a new figure for the quarter", "quarter/FY27Q1", { languages: 12, releases: 1 }],
    ["a figure of the quarter that is gone", "quarter/FY27Q1", { releases: 1 }],
    ["a month that changes a total", "month/2026-10", { new_projects: 4, active_users: 40 }],
    ["a day that changes a total", "day/2026-12-31", { new_projects: 2 }],
    ["a new month that completes an average", "month/2026-12", { active_users: 42 }],
  ])("refuses %s, and stores nothing", async (_, address, figures) => {
    const before = await submissions();

    expect(await send("maple", address, figures)).toBe("final");
    expect(await submissions()).toBe(before);
    expect(await status()).toBe("department approved");
  });

  it.each<[string, string, Figures]>([
    ["a week", "week/2026-12-21", { new_projects: 9 }],
    ["a week that ends in the next quarter", "week/2026-12-28", { new_projects: 9 }],
    ["a day of a month that was sent itself", "day/2026-10-15", { new_projects: 9 }],
    ["a new month that changes no figure", "month/2026-12", { languages: 9 }],
    ["the same total for the quarter", "quarter/FY27Q1", { languages: 12, new_projects: 39 }],
    ["another quarter", "quarter/FY26Q4", { languages: 9 }],
  ])("accepts %s", async (_, address, figures) => {
    const before = (await submissions()) ?? 0;

    expect(await send("maple", address, figures)).toBe("stored");
    expect(await submissions()).toBe(before + 1);
    expect(await status()).toBe("department approved");
  });

  it("accepts the same figures again, which changes nothing", async () => {
    const before = await submissions();

    expect(await send("maple", "quarter/FY27Q1", { languages: 12 })).toBe("stored");
    expect(await submissions()).toBe(before);
  });

  it("does not stop another product", async () => {
    expect(await send("birch", "quarter/FY27Q1", { languages: 13 })).toBe("stored");
  });
});

describe("reopening a quarter", () => {
  beforeEach(async () => {
    await send("maple", "quarter/FY27Q1", { languages: 12 });
    await approve();
    await approveForDepartment();
  });

  it("makes it a draft without changes, and writes down who did it and why", async () => {
    expect(await reopenQuarter({ reason: "  Languages were counted twice  " })).toBe("reopened");

    expect((await review())?.approval).toMatchObject({ status: "draft", changes: [] });
    expect((await log()).at(-1)).toEqual({
      by: "petra@example.org",
      action: "reopened FY27Q1 of Maple (maple): Languages were counted twice",
    });
  });

  it("lets the product change its figures again", async () => {
    await reopenQuarter();

    expect(await send("maple", "quarter/FY27Q1", { languages: 13 })).toBe("stored");
    expect(await status()).toBe("draft");
  });

  it("needs both approvals again, also without changes", async () => {
    await reopenQuarter();
    expect(await approveForDepartment()).toBe("figures changed");

    await approve();
    expect(await status()).toBe("owner approved");
    await approveForDepartment();
    expect(await status()).toBe("department approved");
  });

  it("also ends earlier approvals, for figures that were replaced since", async () => {
    await reopenQuarter();
    await approve();
    await send("maple", "quarter/FY27Q1", { languages: 13 });
    await approve();
    await approveForDepartment();

    await reopenQuarter();

    expect(await status()).toBe("draft");
    await send("maple", "quarter/FY27Q1", { languages: 12 });
    expect(await status()).toBe("draft");
  });

  it("is only for approvers", async () => {
    for (const roles of [
      staff,
      [{ role: "administrator" }],
      [{ role: "member", productId: maple }],
      [{ role: "owner", productId: maple }],
    ] satisfies Role[][]) {
      expect((await review(roles))?.approval.mayReopen ?? false).toBe(false);
      expect(await reopenQuarter({ roles })).toBe("refused");
    }
    expect((await review())?.approval.mayReopen).toBe(true);
    expect(await status()).toBe("department approved");
  });

  it("is refused for someone who lost their role after they opened the page", async () => {
    const finalSince = (await review())?.approval.finalSince ?? "";
    await setRoles("petra@example.org", [{ role: "owner", productId: maple }]);

    const request = { ...asked, by: "petra@example.org", finalSince, reason: "A mistake" };
    expect(await reopen(database, request)).toBe("refused");
    expect(await status()).toBe("department approved");
  });

  it.each([
    ["nothing", ""],
    ["only spaces", " \t\n "],
    ["more than 500 characters", "a".repeat(501)],
    ["more than one line", "One\nPetra reopened something else"],
    ["a character that can't be stored", "a\0b"],
    ["only characters that nobody can see", "\u200B \u2060\u3164"],
    ["a character that turns the text around", "A \u202Emistake"],
  ])("needs a reason, and not %s", async (_, reason) => {
    expect(await reopenQuarter({ reason })).toBe("reason refused");
    expect(await status()).toBe("department approved");
    expect(await log()).toHaveLength(2);
  });

  it("accepts a reason of 500 characters, whatever is around it", async () => {
    expect(await reopenQuarter({ reason: ` ${"é".repeat(500)} ` })).toBe("reopened");
  });

  it("happens once when two people do it at the same moment", async () => {
    await setRoles("petra@example.org", approver);
    await setRoles("paul@example.org", approver);
    const finalSince = (await review())?.approval.finalSince ?? "";
    const request = { ...asked, finalSince, reason: "A mistake" };

    const outcomes = await Promise.all(
      ["petra@example.org", "paul@example.org"].map((by) => reopen(database, { ...request, by })),
    );

    expect(outcomes.toSorted()).toEqual(["not final", "reopened"]);
    expect(await log()).toHaveLength(3);
  });

  it("does nothing from an old page, also when the quarter is final again", async () => {
    const finalSince = (await review())?.approval.finalSince ?? "";
    await reopenQuarter();
    expect(await reopenQuarter({ finalSince })).toBe("not final");
    await approve();
    await approveForDepartment();

    expect(await reopenQuarter({ finalSince })).toBe("not final");
    expect(await status()).toBe("department approved");
  });

  it.each(["", "yesterday"])(
    "does nothing when the page did not say what it showed: '%s'",
    async (finalSince) => {
      expect(await reopenQuarter({ finalSince })).toBe("not final");
      await send("maple", "quarter/FY26Q4", { languages: 9 });
      expect(await reopenQuarter({ finalSince, quarter: "FY26Q4" })).toBe("not final");
    },
  );

  it("does not touch another quarter or product", async () => {
    await send("maple", "quarter/FY26Q4", { languages: 11 });
    await send("birch", "quarter/FY27Q1", { languages: 9 });
    const before = async () => (await review(approver, "maple", "FY26Q4"))?.approval;
    const birch = async () => (await review(approver, "birch"))?.approval;
    await approve({ quarter: "FY26Q4", upTo: (await before())?.newestId ?? 0 });
    await approve({ product: "birch", upTo: (await birch())?.newestId ?? 0 });

    await reopenQuarter();

    expect((await before())?.status).toBe("owner approved");
    expect((await birch())?.status).toBe("owner approved");
  });
});

describe("a decision about a quarter and new figures at the same moment", () => {
  beforeEach(async () => {
    await send("maple", "quarter/FY27Q1", { languages: 12 });
    await approve();
  });

  /** Lets both wait for the product, so that the first one goes first. */
  async function inOrder<First, Second>(
    first: () => Promise<First>,
    second: () => Promise<Second>,
  ): Promise<[First, Second]> {
    const letGo = await holdMaple();
    const one = first();
    await waiting(1);
    const two = second();
    await waiting(2);
    await letGo();
    return Promise.all([one, two]);
  }

  it("refuses the figures when the approval was first", async () => {
    const sendMaple = await senderFor("maple");

    expect(
      await inOrder(
        () => approveForDepartment(),
        () => sendMaple("quarter/FY27Q1", { languages: 13 }),
      ),
    ).toEqual(["approved", "final"]);
    expect(await status()).toBe("department approved");
  });

  it("refuses the approval when the figures were first", async () => {
    const sendMaple = await senderFor("maple");
    const upTo = (await review())?.approval.newestId ?? 0;

    expect(
      await inOrder(
        () => sendMaple("quarter/FY27Q1", { languages: 13 }),
        () => approveForDepartment({ upTo }),
      ),
    ).toEqual(["stored", "figures changed"]);
    expect(await status()).toBe("corrected");
  });

  it("accepts the figures when reopening was first, and refuses them when it was not", async () => {
    await approveForDepartment();
    const sendMaple = await senderFor("maple");
    const sendNew = () => sendMaple("quarter/FY27Q1", { languages: 13 });

    expect(await inOrder(sendNew, () => reopenQuarter())).toEqual(["final", "reopened"]);
    await approve();
    await approveForDepartment();
    expect(await inOrder(() => reopenQuarter(), sendNew)).toEqual(["reopened", "stored"]);
    expect(await status()).toBe("draft");
  });
});

it("an approval by the owner shows nothing to someone without a role for the product", async () => {
  await send("maple", "quarter/FY27Q1", { languages: 12 });
  await approve();

  for (const roles of [staff, [{ role: "owner" as const, productId: maple + 1 }]]) {
    expect(await review(roles)).toBeUndefined();
    const overview = await loadOverview(database, { roles, quarter: "FY27Q1", now });
    expect(overview?.products.filter(({ name }) => name === "Maple")).toEqual([]);
  }
});

it("someone who lost their role after they opened the page can no longer approve", async () => {
  await send("maple", "quarter/FY27Q1", { languages: 12 });
  const petra = { ...(await asShown()), by: "petra@example.org" };

  await setRoles(petra.by, []);
  expect(await approveAsOwner(database, { ...petra, acceptsMissing: true })).toBe("refused");
  expect(await status()).toBe("draft");

  await approve();
  await setRoles(petra.by, [{ role: "owner", productId: maple }]);
  expect(await approveAsDepartment(database, petra)).toBe("refused");
  expect(await status()).toBe("owner approved");
});

it("someone who loses their role while their approval waits can no longer approve", async () => {
  await send("maple", "quarter/FY27Q1", { languages: 12 });
  const petra = { ...(await asShown()), by: "petra@example.org", acceptsMissing: true };
  await setRoles(petra.by, approver);
  const letGo = await holdMaple();

  const outcome = approveAsOwner(database, petra);
  await waiting(1);
  await setRoles(petra.by, []);
  await letGo();

  expect(await outcome).toBe("refused");
  expect(await status()).toBe("draft");
});

describe("the time to review", () => {
  const quarter = period("quarter/FY27Q1");

  it("is three weeks after the quarter ends", () => {
    expect(reviewUntil(quarter)).toBe("2027-01-21");
    expect(isLate(quarter, "draft", new Date("2027-01-21T23:59:59Z"))).toBe(false);
    expect(isLate(quarter, "draft", new Date("2027-01-22T00:00:00Z"))).toBe(true);
  });

  // A correction can arrive long after that date, so its owner is not late.
  it.each(["owner approved", "department approved", "corrected"] as const)(
    "no longer counts when a quarter is %s",
    (status) => {
      expect(isLate(quarter, status, new Date("2027-01-22T00:00:00Z"))).toBe(false);
    },
  );
});
