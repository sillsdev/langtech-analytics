import { describe, expect, it } from "vitest";
import { daysOf, parsePeriod, periodAddress, type Period } from "@/periods/period";
import type { Figures } from "./figures";
import { monthValue, quarterFigure, type Sent } from "./quarter";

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

describe("the figure of a month", () => {
  const month = period("month/2026-11");
  const days = everyDayOf("month/2026-11", { new_projects: 1, active_users: 40 });

  it("is the one that was sent for it", () => {
    expect(monthValue("active_users", month, [october, november, ...days])).toBe(44);
  });

  it("is otherwise the sum of all its days, when they can be added up", () => {
    expect(monthValue("new_projects", month, days)).toBe(30);
    expect(monthValue("new_projects", month, days.slice(1))).toBeUndefined();
    expect(monthValue("active_users", month, days)).toBeUndefined();
  });
});
