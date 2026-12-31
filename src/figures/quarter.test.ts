import { describe, expect, it } from "vitest";
import { daysOf, parsePeriod, periodAddress, type Period } from "@/periods/period";
import { withAverage, type Figures, type Metric } from "./figures";
import * as rules from "./quarter";
import type { Sent } from "./quarter";

const metric = (id: number, apiName: string, name: string, addsUp: boolean): Metric => ({
  id,
  productId: null,
  apiName,
  name,
  counts: "",
  about: "Users",
  addsUp,
  addedAt: null,
});

const metrics = [
  metric(1, "active_users", "Active users", false),
  metric(2, "new_projects", "New projects", true),
  metric(3, "languages", "Languages", false),
  metric(4, "releases", "Releases", true),
];

function quarterFigure(apiName: string, quarter: Period, all: Sent[]) {
  const found = withAverage(metrics).find((metric) => metric.apiName === apiName);
  if (!found) throw new Error(`There is no metric ${apiName}.`);
  return rules.quarterFigure(found, quarter, all);
}

function period(address: string): Period {
  const [kind = "", text = ""] = address.split("/");
  const result = parsePeriod(kind, text);
  if ("problem" in result) throw new Error(result.problem);
  return result.period;
}

const sent = (address: string, figures: Figures, other: Partial<Sent> = {}): Sent => ({
  period: period(address),
  source: "API",
  receivedOn: "2027-01-04",
  figures,
  ...other,
});

const everyDayOf = (month: string, figures: Figures) =>
  daysOf(period(month)).map((day) => sent(periodAddress(day), figures));

const quarter = period("quarter/FY27Q1");
const october = sent("month/2026-10", { new_projects: 3, active_users: 40 });
const november = sent("month/2026-11", { new_projects: 5, active_users: 44 });
const december = sent("month/2026-12", { new_projects: 4, active_users: 42 });

describe("the figure of a quarter", () => {
  it("is the one that was sent for the quarter, whatever the months say", () => {
    const all = [october, november, december, sent("quarter/FY27Q1", { new_projects: 20 })];

    expect(quarterFigure("new_projects", quarter, all)).toEqual({
      value: 20,
      source: "API",
      receivedOn: "2027-01-04",
      explanation: "Sent for the quarter",
    });
  });

  it("is otherwise the sum of the months", () => {
    expect(quarterFigure("new_projects", quarter, [october, november, december])).toEqual({
      value: 12,
      source: "API",
      receivedOn: "2027-01-04",
      explanation: "Added up: 3 + 5 + 4",
    });
  });

  it("can be 0, which is not the same as missing", () => {
    const months = ["month/2026-10", "month/2026-11", "month/2026-12"];
    const all = months.map((month) => sent(month, { releases: 0 }));

    expect(quarterFigure("releases", quarter, all).value).toBe(0);
    expect(quarterFigure("releases", quarter, [sent("quarter/FY27Q1", { releases: 0 })])).toEqual({
      value: 0,
      source: "API",
      receivedOn: "2027-01-04",
      explanation: "Sent for the quarter",
    });
  });

  it("uses all the days of a month that was not sent itself", () => {
    const days = everyDayOf("month/2026-11", { new_projects: 1 });

    expect(quarterFigure("new_projects", quarter, [october, ...days, december])).toMatchObject({
      value: 37,
      explanation: "Added up: 3 + 30 + 4",
    });
  });

  it("does not add the days to a month that was sent", () => {
    const days = everyDayOf("month/2026-11", { new_projects: 1 });

    expect(quarterFigure("new_projects", quarter, [october, ...days, november, december])).toEqual(
      quarterFigure("new_projects", quarter, [october, november, december]),
    );
  });

  it("names every source that it was added up from", () => {
    const other = sent("month/2026-11", { new_projects: 5 }, { source: "Other source" });

    expect(quarterFigure("new_projects", quarter, [october, other, december]).source).toBe(
      "API, Other source",
    );
  });

  it("is as old as the newest figure in it", () => {
    const late = sent("month/2026-11", { new_projects: 5 }, { receivedOn: "2027-02-01" });

    expect(quarterFigure("new_projects", quarter, [october, late, december]).receivedOn).toBe(
      "2027-02-01",
    );
  });

  it("does not use another quarter", () => {
    const before = sent("quarter/FY26Q4", { new_projects: 9 });

    expect(quarterFigure("new_projects", quarter, [before]).value).toBeUndefined();
  });
});

describe("a missing figure says", () => {
  it.each([
    ["one month", [october, december], "November was not sent"],
    ["two months", [october], "November and December were not sent"],
    [
      "a month without this metric",
      [october, sent("month/2026-11", { downloads: 7 }), december],
      "November was not sent",
    ],
    [
      "a few days",
      [october, ...everyDayOf("month/2026-11", { new_projects: 1 }).slice(2), december],
      "November is not complete: 2 days were not sent",
    ],
    [
      "one day",
      [october, ...everyDayOf("month/2026-11", { new_projects: 1 }).slice(1), december],
      "November is not complete: 1 day was not sent",
    ],
    ["everything", [], "Not sent for the quarter, its months or its days"],
  ])("that %s is missing", (_, all, explanation) => {
    expect(quarterFigure("new_projects", quarter, all)).toEqual({ explanation });
  });

  it("that its months can't be added up, and shows them", () => {
    expect(quarterFigure("active_users", quarter, [october, november, december])).toEqual({
      explanation:
        "Only months were sent, and they can’t be added up: October 40, November 44, December 42",
    });
  });

  it("that its days can't be added up", () => {
    const days = everyDayOf("month/2026-11", { active_users: 40 });

    expect(quarterFigure("active_users", quarter, days)).toEqual({
      explanation: "Only days were sent, and they can’t be added up",
    });
  });
});

describe("the average of monthly active users", () => {
  const average = (all: Sent[]) => quarterFigure("average_monthly_active_users", quarter, all);

  it("is worked out from the three months, and rounded to a whole number", () => {
    const late = sent("month/2026-11", { active_users: 45 }, { receivedOn: "2027-02-01" });

    expect(average([october, late, december])).toEqual({
      value: 42,
      source: "API",
      receivedOn: "2027-02-01",
      explanation: "Average of the months: 40, 45, 42",
    });
    expect(average([october, sent("month/2026-11", { active_users: 46 }), december]).value).toBe(
      43,
    );
  });

  it.each([
    ["one month", [october, december], "November was not sent"],
    ["two months", [october], "November and December were not sent"],
    ["every month", [sent("quarter/FY27Q1", { active_users: 90 })], "No months were sent"],
    [
      "a month of which only the days were sent",
      [october, ...everyDayOf("month/2026-11", { active_users: 40 }), december],
      "November was not sent",
    ],
  ])("is empty without %s", (_, all, explanation) => {
    expect(average(all)).toEqual({ explanation });
  });
});

describe("the figures of a quarter that changed", () => {
  const months = [october, november, december];
  const changed = (after: Sent[]) =>
    rules
      .changedFigures(metrics, quarter, months, after)
      .map(({ name, before, after }) => [name, before, after]);

  it("are the ones with another value, new ones and ones that are gone", () => {
    const after = [
      sent("month/2026-10", { active_users: 43 }),
      november,
      december,
      sent("quarter/FY27Q1", { languages: 12 }),
    ];

    expect(changed(after)).toEqual([
      ["Average monthly active users", 42, 43],
      ["New projects", 12, undefined],
      ["Languages", undefined, 12],
    ]);
  });

  it("don't include a total that is the same in another way", () => {
    const quarterItself = sent("quarter/FY27Q1", { new_projects: 12 });
    const others = [
      sent("month/2026-10", { new_projects: 4, active_users: 42 }),
      sent("month/2026-11", { new_projects: 4, active_users: 42 }),
      december,
    ];

    expect(changed([...months, quarterItself])).toEqual([]);
    expect(changed(others)).toEqual([]);
  });
});
