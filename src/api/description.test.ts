import { glob } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { testDatabase } from "@/database/testing";
import { getFigures, patchFigures, putFigures } from "@/figures/endpoint";
import { listMetrics } from "@/figures/storage";
import { parsePeriod } from "@/periods/period";
import { addProduct, createToken } from "@/products/products";
import api from "../../openapi.json";

// Other teams build on openapi.json, so these tests fail when it says something else than the API does.

const database = await testDatabase();
const figures = api.paths["/v1/products/{product}/figures/{kind}/{period}"];
const { schemas } = api.components;
const example = figures.put.requestBody.content["application/json"].example;
const valid = { product: "scriptureforge", kind: "month", period: "2026-10" };
let token: string;

beforeAll(async () => {
  await addProduct(database, { slug: "scriptureforge", name: "Scripture Forge" });
  ({ token } = await createToken(database, "scriptureforge"));
});

function send(
  method: "PUT" | "PATCH" | "GET",
  change: Partial<typeof valid>,
  body?: string,
  bearer = token,
  now = new Date("2026-11-05T12:00:00Z"),
) {
  const headers = { Authorization: `Bearer ${bearer}` };
  const request = new Request("https://analytics.example", { method, headers, body: body ?? null });
  const address = { ...valid, ...change };
  if (method === "GET") return getFigures(request, address, database);
  const sendFigures = method === "PUT" ? putFigures : patchFigures;
  return sendFigures(request, address, database, now);
}

it("describes every endpoint and nothing else", async () => {
  const found: Record<string, string[]> = {};
  for await (const file of glob("src/app/v1/**/route.ts")) {
    const path = file.replaceAll("\\", "/").replace(/^src\/app(.*)\/route\.ts$/, "$1");
    const endpoints = (await import(pathToFileURL(resolve(file)).href)) as object;
    found[path.replaceAll("[", "{").replaceAll("]", "}")] = Object.keys(endpoints).sort();
  }

  const described = Object.entries(api.paths).map(([path, parts]) => [
    path,
    Object.keys(parts)
      .filter((part) => part !== "parameters")
      .map((method) => method.toUpperCase())
      .sort(),
  ]);
  expect(Object.fromEntries(described)).toEqual(found);
});

it("explains the metrics that every product can send in the same words as the site", async () => {
  const described = Object.entries(schemas.Metrics.properties);

  expect(described.map(([name, { description }]) => [name, description])).toEqual(
    (await listMetrics(database, [])).map(({ apiName, counts }) => [apiName, counts]),
  );
});

it("shows periods that the API accepts", () => {
  const [, kinds, periods] = figures.parameters;
  const examples = Object.entries(periods?.examples ?? {});

  expect(examples.map(([kind]) => kind).sort()).toEqual([...(kinds?.schema.enum ?? [])].sort());
  for (const [kind, { value }] of examples) {
    expect(parsePeriod(kind, value), value).toHaveProperty("period");
  }
});

describe("every response in the description", () => {
  const good = JSON.stringify(example);
  const added = JSON.stringify(figures.patch.requestBody.content["application/json"].example);
  const changeFinalQuarter = async (method: "PUT" | "PATCH") => {
    const quarter = { kind: "quarter", period: "FY27Q1" };
    const later = new Date("2027-01-10T12:00:00Z");
    await send("PUT", quarter, good, token, later);
    await database.query(
      `insert into approvals (submission_id, level)
      select id, level from submissions, unnest(array['owner', 'department']) as level
      where period_kind = 'quarter'
      on conflict do nothing`,
    );
    return send(method, quarter, '{ "metrics": { "downloads": 1 } }', token, later);
  };
  const causes = {
    put: {
      200: () => send("PUT", {}, good),
      400: () => send("PUT", { period: "2026-11" }, good),
      401: () => send("PUT", {}, good, "wrong"),
      403: () => send("PUT", { product: "fieldworks" }, good),
      409: () => changeFinalQuarter("PUT"),
      413: () => send("PUT", {}, " ".repeat(16 * 1024 + 1)),
      422: () => send("PUT", {}, '{ "metrics": { "downloads": -1 } }'),
    },
    patch: {
      200: async () => {
        await send("PUT", {}, good);
        return send("PATCH", {}, added);
      },
      400: () => send("PATCH", { period: "2026-11" }, added),
      401: () => send("PATCH", {}, added, "wrong"),
      403: () => send("PATCH", { product: "fieldworks" }, added),
      409: () => changeFinalQuarter("PATCH"),
      413: () => send("PATCH", {}, " ".repeat(16 * 1024 + 1)),
      422: () => send("PATCH", {}, '{ "metrics": { "downloads": -1 } }'),
    },
    get: {
      200: async () => {
        await send("PUT", {}, good);
        return send("GET", {});
      },
      400: () => send("GET", { period: "2026-13" }),
      401: () => send("GET", {}, undefined, "wrong"),
      403: () => send("GET", { product: "fieldworks" }),
      404: () => send("GET", { period: "2026-09" }),
    },
  };

  describe.each(["put", "patch", "get"] as const)("to %s", (method) => {
    // The default response is for errors on our side; responses.test.ts covers it.
    const responses = Object.entries(figures[method].responses).filter(
      ([status]) => status !== "default",
    );

    it("has a request here that causes it", () => {
      expect(Object.keys(causes[method])).toEqual(responses.map(([status]) => status));
    });

    it.each(responses)("gives %s with the body it shows", async (status, shown) => {
      const cause = Object.entries(causes[method]).find(([code]) => code === status)?.[1];
      const response = await cause?.();

      expect(response?.status).toBe(Number(status));
      expect(await response?.json()).toEqual(shown.content["application/json"].example);
    });
  });
});
