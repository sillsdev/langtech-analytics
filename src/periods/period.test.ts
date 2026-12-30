import { describe, expect, it } from "vitest";
import { hasEnded, parsePeriod, periodAddress, type Period } from "./period";

function period(address: string): Period {
  const [kind = "", text = ""] = address.split("/");
  const result = parsePeriod(kind, text);
  if ("problem" in result) throw new Error(`${address}: ${result.problem}`);
  return result.period;
}

function problem(address: string): string | undefined {
  const [kind = "", text = ""] = address.split("/");
  const result = parsePeriod(kind, text);
  return "problem" in result ? result.problem : undefined;
}

describe("parsePeriod", () => {
  it.each([
    ["day/2026-10-15", "2026-10-15"],
    ["day/2028-02-29", "2028-02-29"],
    ["week/2026-10-12", "2026-10-12"],
    ["week/2026-12-28", "2026-12-28"],
    ["month/2026-10", "2026-10-01"],
    ["quarter/FY27Q1", "2026-10-01"],
    ["quarter/FY27Q2", "2027-01-01"],
    ["quarter/FY27Q3", "2027-04-01"],
    ["quarter/FY27Q4", "2027-07-01"],
  ])("reads %s as the period that starts on %s", (address, firstDay) => {
    expect(period(address)).toEqual({ kind: address.split("/")[0], firstDay });
  });

  it.each([
    ["day/2026-02-30", "2026-10-15"],
    ["day/2026-10", "2026-10-15"],
    ["day/2026-10-15T00:00", "2026-10-15"],
    ["day/ 2026-10-15", "2026-10-15"],
    ["week/2026-W42", "2026-10-12"],
    ["month/2026-13", "2026-10"],
    ["month/2026-1", "2026-10"],
    ["month/2026-10-01", "2026-10"],
    ["quarter/FY27Q5", "FY27Q1"],
    ["quarter/2026-10", "FY27Q1"],
    ["quarter/fy27q1", "FY27Q1"],
  ])("refuses %s and shows how to write it, such as %s", (address, example) => {
    expect(problem(address)).toContain(example);
  });

  it("refuses a week that doesn't start on a Monday, and names the Monday", () => {
    // An American week starts on Sunday, 11 October.
    expect(problem("week/2026-10-11")).toBe(
      "A week starts on a Monday. 2026-10-11 is in the week of 2026-10-05.",
    );
    expect(problem("week/2027-01-01")).toContain("2026-12-28");
  });

  it.each(["year/2026", "Day/2026-10-15", "toString/2026", "/2026"])(
    "refuses %s and names the kinds that exist",
    (address) => {
      expect(problem(address)).toBe("Use one of these kinds of period: day, week, month, quarter.");
    },
  );
});

describe("periodAddress", () => {
  it.each([
    "day/2026-10-15",
    "week/2026-10-12",
    "month/2026-10",
    "quarter/FY27Q1",
    "quarter/FY27Q2",
    "quarter/FY27Q4",
    "quarter/FY05Q1",
  ])("writes %s the way it was read", (address) => {
    expect(periodAddress(period(address))).toBe(address);
  });
});

describe("hasEnded", () => {
  it.each([
    ["day/2026-10-15", "2026-10-16"],
    ["week/2026-10-12", "2026-10-19"],
    ["month/2026-12", "2027-01-01"],
    ["month/2028-02", "2028-03-01"],
    ["quarter/FY27Q1", "2027-01-01"],
  ])("lets %s end when %s starts in UTC", (address, nextDay) => {
    const nextStart = Date.parse(`${nextDay}T00:00:00Z`);

    expect(hasEnded(period(address), new Date(nextStart - 1))).toBe(false);
    expect(hasEnded(period(address), new Date(nextStart))).toBe(true);
  });
});
