import { expect, it } from "vitest";
import { writeChange } from "./format";

it.each([
  ["a rise", 480, 461, "+4% (461)"],
  ["a fall", 102, 188, "−46% (188)"],
  ["a large rise", 2310, 100, "+2,210% (100)"],
  ["a change too small to see", 1000, 1001, "0% (1,001)"],
  ["no change", 4, 4, "No change (4)"],
  ["no change from nothing", 0, 0, "No change (0)"],
  ["a rise from nothing, which has no percentage", 5, 0, "(0)"],
  ["a figure that is missing now", undefined, 18, "(18)"],
  ["a figure that was missing before", 12, undefined, ""],
])("writes %s", (_, value, before, text) => {
  expect(writeChange(value, before)).toBe(text);
});
