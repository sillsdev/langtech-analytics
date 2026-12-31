import { describe, expect, it } from "vitest";
import { dashboardOfOther, metricOptions } from "./metric-options";

describe("the dashboard of another product", () => {
  it("keeps a metric that all products have", () => {
    const shown = { metric: "downloads", isOwn: false, per: "months" };
    expect(dashboardOfOther("birch", shown)).toBe("/dashboard/birch?metric=downloads&per=months");
  });

  it("starts with its own first metric when only this product has the one that is open", () => {
    const shown = { metric: "books", isOwn: true, per: "quarters" };
    expect(dashboardOfOther("birch", shown)).toBe("/dashboard/birch?per=quarters");
  });
});

it("the metrics that only this product has are apart, under its name", () => {
  const metrics = [
    { metric: "downloads", name: "Downloads", isOwn: false },
    { metric: "books", name: "Books", isOwn: true },
  ];

  expect(metricOptions("Maple", metrics, (metric) => `?metric=${metric}`)).toEqual({
    options: [{ name: "Downloads", address: "?metric=downloads" }],
    more: { heading: "Only for Maple", options: [{ name: "Books", address: "?metric=books" }] },
  });
});
