import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { atEveryMoment, testDatabase } from "@/database/testing";
import { addPerson, giveRole } from "@/people/people";
import { addProduct, createToken, withdrawToken } from "@/products/products";
import { approveAsDepartment, approveAsOwner } from "./approve";
import { getFigures, patchFigures, putFigures } from "./endpoint";
import { loadReview } from "./review";

const now = new Date("2026-11-05T12:00:00Z");
const october = "maple/month/2026-10";

const database = await testDatabase();
let token: string;
let tokenId: number;

beforeEach(async () => {
  await database.query("truncate products cascade");
  await addProduct(database, { slug: "maple", name: "Maple" });
  await addProduct(database, { slug: "birch", name: "Birch" });
  ({ id: tokenId, token } = await createToken(database, "maple"));
});

interface Options {
  authorization?: string | null;
}

function request(method: string, body: string | null, options: Options): Request {
  const { authorization = `Bearer ${token}` } = options;
  const headers = new Headers(authorization === null ? {} : { Authorization: authorization });
  return new Request("https://analytics.example", { method, headers, body });
}

function address(path: string) {
  const [product = "", kind = "", period = ""] = path.split("/");
  return { product, kind, period };
}

function put(path: string, body: unknown, options: Options = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return putFigures(request("PUT", text, options), address(path), database, now);
}

function patch(path: string, body: unknown, options: Options = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return patchFigures(request("PATCH", text, options), address(path), database, now);
}

function get(path: string, options: Options = {}) {
  return getFigures(request("GET", null, options), address(path), database);
}

/** Withdraws the token that `put`, `patch` and `get` send. */
const withdrawSentToken = () => withdrawToken(database, tokenId);

async function submissions(): Promise<number> {
  return (await database.query("select from submissions")).rowCount ?? 0;
}

async function problemOf(response: Response): Promise<string> {
  return ((await response.json()) as { problem: string }).problem;
}

describe("sending figures", () => {
  it("stores them as a draft that the product can read back", async () => {
    const sent = await put(october, { metrics: { active_users: 42, new_projects: 0 } });
    const read = await get(october);

    const stored = {
      product: "maple",
      period: "month/2026-10",
      metrics: { active_users: 42, new_projects: 0 },
    };
    expect(sent.status).toBe(200);
    expect(await sent.json()).toEqual(stored);
    expect(read.status).toBe(200);
    expect(await read.json()).toEqual(stored);
  });

  it.each(["day/2026-10-15", "week/2026-10-12", "month/2026-10", "quarter/FY26Q4"])(
    "accepts %s",
    async (period) => {
      expect((await put(`maple/${period}`, { metrics: { releases: 1 } })).status).toBe(200);
      expect(await (await get(`maple/${period}`)).json()).toMatchObject({ period });
    },
  );

  it("keeps periods that start on the same day apart", async () => {
    await put("maple/month/2026-10", { metrics: { downloads: 100 } });
    await put("maple/day/2026-10-01", { metrics: { downloads: 5 } });

    expect(await (await get(october)).json()).toMatchObject({ metrics: { downloads: 100 } });
  });

  it("accepts every metric in the specification", async () => {
    const metrics = {
      active_users: 1,
      active_projects: 2,
      new_projects: 3,
      user_countries: 4,
      languages: 5,
      downloads: 6,
      installs: 7,
      releases: 8,
      support_tickets: 9,
      community_topics: Number.MAX_SAFE_INTEGER,
    };

    expect((await put(october, { metrics })).status).toBe(200);
    expect(await (await get(october)).json()).toMatchObject({ metrics });
  });
});

describe("sending a period again", () => {
  it("replaces the whole set, so a metric that is left out is missing", async () => {
    await put(october, { metrics: { active_users: 42, new_projects: 3 } });
    await put(october, { metrics: { active_users: 40 } });

    const { metrics } = (await (await get(october)).json()) as { metrics: unknown };
    expect(metrics).toEqual({ active_users: 40 });
  });

  it("keeps the earlier values", async () => {
    await put(october, { metrics: { active_users: 42 } });
    await put(october, { metrics: { active_users: 40 } });

    const { rows } = await database.query("select value from figures order by submission_id");
    expect(rows).toEqual([{ value: "42" }, { value: "40" }]);
  });

  it("remembers which token sent which figures", async () => {
    await put(october, { metrics: { active_users: 42 } });
    const next = await createToken(database, "maple");
    await put(
      october,
      { metrics: { active_users: 40 } },
      { authorization: `Bearer ${next.token}` },
    );

    const { rows } = await database.query("select token_id from submissions order by id");
    expect(rows).toEqual([{ token_id: tokenId }, { token_id: next.id }]);
  });

  it("changes nothing when the figures are the same", async () => {
    await put(october, { metrics: { active_users: 42, new_projects: 3 } });
    const again = await put(october, { metrics: { new_projects: 3, active_users: 42 } });

    expect(again.status).toBe(200);
    expect(await submissions()).toBe(1);
  });

  it("stores equal figures once when they arrive at the same moment", async () => {
    const body = { metrics: { active_users: 42 } };
    const responses = await Promise.all(Array.from({ length: 20 }, () => put(october, body)));

    expect(responses.every(({ status }) => status === 200)).toBe(true);
    expect(await submissions()).toBe(1);
  });

  it("can go back to earlier figures", async () => {
    for (const active_users of [42, 40, 42]) await put(october, { metrics: { active_users } });

    expect(await (await get(october)).json()).toMatchObject({ metrics: { active_users: 42 } });
  });
});

describe("adding figures to a period", () => {
  const metricsOf = async (path: string) =>
    ((await (await get(path)).json()) as { metrics: unknown }).metrics;

  it("updates the ones it sends, adds new ones and keeps the others", async () => {
    await put(october, { metrics: { active_users: 42, downloads: 5 } });

    const response = await patch(october, { metrics: { downloads: 0, languages: 15 } });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      product: "maple",
      period: "month/2026-10",
      metrics: { active_users: 42, downloads: 0, languages: 15 },
    });
    expect(await metricsOf(october)).toEqual({ active_users: 42, downloads: 0, languages: 15 });
  });

  it("works for a period without figures, and leaves other periods alone", async () => {
    await put("maple/quarter/FY26Q4", { metrics: { downloads: 5 } });

    expect((await patch(october, { metrics: { languages: 15 } })).status).toBe(200);

    expect(await metricsOf(october)).toEqual({ languages: 15 });
    expect(await metricsOf("maple/quarter/FY26Q4")).toEqual({ downloads: 5 });
  });

  it("changes nothing when they are the same", async () => {
    await put(october, { metrics: { active_users: 42, downloads: 5 } });

    expect((await patch(october, { metrics: { downloads: 5 } })).status).toBe(200);
    expect(await submissions()).toBe(1);
  });

  it("loses nothing when several systems do it at the same moment", async () => {
    const sent = [{ downloads: 5 }, { languages: 15 }, { releases: 1 }, { installs: 7 }];

    await Promise.all(sent.map((metrics) => patch(october, { metrics })));

    expect(await metricsOf(october)).toEqual({
      downloads: 5,
      languages: 15,
      releases: 1,
      installs: 7,
    });
  });

  it.each(['{ "downloads": null }', '{ "downloads": 1, "visits": 1 }'])(
    "stores nothing when a part of %s is refused",
    async (metrics) => {
      await put(october, { metrics: { downloads: 5 } });

      expect((await patch(october, `{ "metrics": ${metrics} }`)).status).toBe(422);
      expect(await metricsOf(october)).toEqual({ downloads: 5 });
    },
  );

  it("remembers which token sent which figures, and the last one for the whole set", async () => {
    await put(october, { metrics: { downloads: 5 } });
    const next = await createToken(database, "maple");
    const authorization = `Bearer ${next.token}`;
    await patch(october, { metrics: { languages: 15 } }, { authorization });

    const { rows } = await database.query(
      `select token_id, array_agg(metric order by metric) as metrics
      from submissions join figures on submission_id = id
      group by id order by id`,
    );
    expect(rows).toEqual([
      { token_id: tokenId, metrics: ["downloads"] },
      { token_id: next.id, metrics: ["downloads", "languages"] },
    ]);
  });
});

describe("a refused token", () => {
  const body = { metrics: { active_users: 42 } };

  it.each([
    ["missing", null],
    ["empty", "Bearer "],
    ["made up", `Bearer lta_${"a".repeat(43)}`],
    ["sent another way", "Basic bWFwbGU6bWFwbGU="],
  ])("gives 401 when it is %s", async (_, authorization) => {
    for (const response of [
      await put(october, body, { authorization }),
      await get(october, { authorization }),
    ]) {
      expect(response.status).toBe(401);
      expect(response.headers.get("WWW-Authenticate")).toBe("Bearer");
    }
    expect(await submissions()).toBe(0);
  });

  it("gives 401 once it is withdrawn", async () => {
    await withdrawSentToken();

    expect((await put(october, body)).status).toBe(401);
  });

  it("gives 401 when it is withdrawn while the request is still arriving", async () => {
    const source = {
      async pull(controller: ReadableStreamDefaultController) {
        await withdrawSentToken();
        controller.enqueue(new TextEncoder().encode(JSON.stringify(body)));
        controller.close();
      },
    };
    // With 0, the body is only asked for when the endpoint reads it, after the first token check.
    const slowBody = new ReadableStream(source, { highWaterMark: 0 });
    const headers = { Authorization: `Bearer ${token}` };
    const slow = { method: "PUT", headers, body: slowBody, duplex: "half" };
    const request = new Request("https://analytics.example", slow);

    const response = await putFigures(request, address(october), database, now);

    expect(response.status).toBe(401);
    expect(await submissions()).toBe(0);
  });

  it.each(["birch/month/2026-10", "no-such-product/month/2026-10"])(
    "gives 403 for %s, which belongs to another product or to none",
    async (path) => {
      expect((await put(path, body)).status).toBe(403);
      expect((await get(path)).status).toBe(403);
      expect(await submissions()).toBe(0);
    },
  );
});

it("a token never reaches the figures of another product that got its old slug", async () => {
  await put(october, { metrics: { active_users: 42 } });
  await database.query("update products set slug = 'acer' where slug = 'maple'");
  await database.query("update products set slug = 'maple' where slug = 'birch'");

  expect((await get(october)).status).toBe(403);
  expect(await (await get("acer/month/2026-10")).json()).toMatchObject({
    metrics: { active_users: 42 },
  });
  const authorization = `Bearer ${(await createToken(database, "maple")).token}`;
  expect((await get(october, { authorization })).status).toBe(404);
});

describe("a refused request", () => {
  it.each([
    ["week/2026-10-13", "2026-10-12"],
    ["month/2026-13", "2026-10"],
    ["year/2026", "day, week, month, quarter"],
  ])("gives 400 for the period %s and explains it", async (period, explanation) => {
    const response = await put(`maple/${period}`, { metrics: { active_users: 1 } });

    expect(response.status).toBe(400);
    expect(await problemOf(response)).toContain(explanation);
    expect((await get(`maple/${period}`)).status).toBe(400);
  });

  it("gives 400 for a period that has not ended", async () => {
    const response = await put("maple/month/2026-11", { metrics: { active_users: 1 } });

    expect(response.status).toBe(400);
    expect(await problemOf(response)).toContain("not ended");
  });

  it.each(["", "{", "active_users=42"])("gives 400 for '%s', which is not JSON", async (body) => {
    expect((await put(october, body)).status).toBe(400);
  });

  it("gives 413 when it is too large", async () => {
    const body = JSON.stringify({ metrics: { active_users: 1 } }) + " ".repeat(20_000);

    expect((await put(october, body)).status).toBe(413);
  });

  it.each([
    [
      "an average that we work out ourselves",
      { metrics: { average_monthly_active_users: 42 } },
      "average_monthly_active_users",
    ],
    ["an unknown metric", { metrics: { active_users: 1, activeUsers: 2 } }, "activeUsers"],
    ["a metric for later", { metrics: { jobs_run: 1 } }, "jobs_run"],
    ["a name that every object has", { metrics: { toString: 1 } }, "toString"],
    ["a negative number", { metrics: { downloads: -1 } }, "downloads"],
    ["a fraction", { metrics: { downloads: 1.5 } }, "downloads"],
    ["a number as text", { metrics: { downloads: "42" } }, "downloads"],
    ["nothing as a value", { metrics: { downloads: null } }, "downloads"],
    ["a number too large to be exact", { metrics: { downloads: 2 ** 53 } }, "downloads"],
    ["no metrics", { metrics: {} }, "at least one"],
    ["a list of metrics", { metrics: [1] }, "metrics"],
    ["an extra field", { metrics: { downloads: 1 }, email: "ann@example.org" }, "metrics"],
    ["a list", [], "metrics"],
    ["null", null, "metrics"],
  ])("gives 422 for %s, names the problem and stores nothing", async (_, body, named) => {
    const response = await put(october, body);

    expect(response.status).toBe(422);
    expect(await problemOf(response)).toContain(named);
    expect(await submissions()).toBe(0);
  });
});

describe("reading figures", () => {
  it("gives 404 when the product sent nothing for the period", async () => {
    expect((await get(october)).status).toBe(404);
  });
});

describe("every response", () => {
  it("must not be stored by a browser or a server on the way", async () => {
    await put(october, { metrics: { active_users: 42 } });

    for (const response of [await get(october), await get(october, { authorization: null })]) {
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
  });

  it("logs nothing about a refused request", async () => {
    const log = [vi.spyOn(console, "log"), vi.spyOn(console, "warn"), vi.spyOn(console, "error")];

    await put(october, { metrics: { email: "ann@example.org" } });
    await put(october, { metrics: { active_users: 1 } }, { authorization: "Bearer wrong" });

    for (const spy of log) expect(spy).not.toHaveBeenCalled();
  });
});

describe("the status of a quarter", () => {
  const quarter = "maple/quarter/FY26Q4";
  const by = "petra@example.org";
  const role = { role: "approver" as const };
  const asked = { roles: [role], product: "maple", quarter: "FY26Q4", now };
  const seen = async () => ({
    ...asked,
    by,
    upTo: (await loadReview(database, asked))?.approval.newestId ?? 0,
  });
  const statusOf = async (response: Response) =>
    ((await response.json()) as { status?: string }).status;

  beforeAll(() => addPerson(database, { by: "test", email: by, name: "Petra" }));

  beforeEach(async () => {
    await giveRole(database, { by: "test", email: by, role });
    await put(quarter, { metrics: { releases: 1 } });
  });

  it("says how far its approval is", async () => {
    expect(await statusOf(await get(quarter))).toBe("draft");

    await approveAsOwner(database, { ...(await seen()), acceptsMissing: true });
    expect(await statusOf(await get(quarter))).toBe("owner_approved");

    await approveAsDepartment(database, await seen());
    expect(await statusOf(await get(quarter))).toBe("department_approved");
    expect(await statusOf(await put(quarter, { metrics: { releases: 1 } }))).toBe(
      "department_approved",
    );
  });

  it("is a draft again when a figure changes that only the owner approved", async () => {
    await approveAsOwner(database, { ...(await seen()), acceptsMissing: true });

    expect(await statusOf(await put(quarter, { metrics: { releases: 2 } }))).toBe("draft");
  });

  it("stays when figures are added that are the same, and is a draft again when one is new", async () => {
    await approveAsOwner(database, { ...(await seen()), acceptsMissing: true });

    expect(await statusOf(await patch(quarter, { metrics: { releases: 1 } }))).toBe(
      "owner_approved",
    );
    expect(await statusOf(await patch(quarter, { metrics: { languages: 3 } }))).toBe("draft");
  });

  it.each(["quarter/FY26Q4", "month/2026-09"])(
    "stays when it is final, and adding a figure to %s gives 409",
    async (period) => {
      await put("maple/month/2026-07", { metrics: { downloads: 1 } });
      await put("maple/month/2026-08", { metrics: { downloads: 1 } });
      await approveAsOwner(database, { ...(await seen()), acceptsMissing: true });
      await approveAsDepartment(database, await seen());
      const before = await submissions();

      expect((await patch(`maple/${period}`, { metrics: { downloads: 3 } })).status).toBe(409);
      expect(await statusOf(await patch(quarter, { metrics: { releases: 1 } }))).toBe(
        "department_approved",
      );
      expect(await submissions()).toBe(before);
    },
  );

  it("stays when it is final, and a month gets a figure that doesn't add up to a quarter", async () => {
    for (const month of ["2026-07", "2026-08", "2026-09"]) {
      await put(`maple/month/${month}`, { metrics: { downloads: 1 } });
    }
    await approveAsOwner(database, { ...(await seen()), acceptsMissing: true });
    await approveAsDepartment(database, await seen());

    const added = await patch("maple/month/2026-09", { metrics: { languages: 3 } });

    expect(added.status).toBe(200);
    expect(await statusOf(await get(quarter))).toBe("department_approved");
  });

  it("stays when it is final, and a change gives 409", async () => {
    await approveAsOwner(database, { ...(await seen()), acceptsMissing: true });
    await approveAsDepartment(database, await seen());

    const refused = await put(quarter, { metrics: { releases: 2 } });

    expect(refused.status).toBe(409);
    expect(await problemOf(refused)).toBe(
      "This changes FY26Q4, which is final. Ask an approver to reopen it.",
    );
    expect(await (await get(quarter)).json()).toMatchObject({
      status: "department_approved",
      metrics: { releases: 1 },
    });
  });

  it("belongs to the figures in the same answer, also when others arrive", async () => {
    await approveAsOwner(database, { ...(await seen()), acceptsMissing: true });
    const undo = () => put(quarter, { metrics: { releases: 1 } });

    await atEveryMoment(database, undo, async (busy) => {
      await put(quarter, { metrics: { releases: 2 } });
      const answer: unknown = await (
        await getFigures(request("GET", null, {}), address(quarter), busy)
      ).json();

      expect([
        {
          product: "maple",
          period: "quarter/FY26Q4",
          metrics: { releases: 1 },
          status: "owner_approved",
        },
        { product: "maple", period: "quarter/FY26Q4", metrics: { releases: 2 }, status: "draft" },
      ]).toContainEqual(answer);
    });
  });

  it.each(["day/2026-09-21", "week/2026-09-21", "month/2026-09"])(
    "is not there for %s",
    async (period) => {
      const sent = await put(`maple/${period}`, { metrics: { releases: 1 } });

      expect(await sent.json()).not.toHaveProperty("status");
      expect(await (await get(`maple/${period}`)).json()).not.toHaveProperty("status");
    },
  );
});
