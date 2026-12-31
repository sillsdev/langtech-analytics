import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Bars } from "./bars";

/** What stands above each bar. */
function numbersOf(values: (number | undefined)[]) {
  const bars = values.map((value, index) => ({ name: `Bar ${String(index)}`, axis: [], value }));
  const chart = renderToStaticMarkup(createElement(Bars, { label: "Made up", bars }));
  return chart
    .split("<g>")
    .slice(1)
    .map((bar) => /<text[^>]*>([^<]*)/.exec(bar)?.[1]);
}

const many = (count: number) => Array.from({ length: count }, () => 5);
const none = (count: number) => Array.from({ length: count }, () => undefined);

describe("the numbers above the bars", () => {
  it("are all there for a few bars, and a gap is not 0", () => {
    expect(numbersOf([1200, undefined, 0])).toEqual(["1,200", "–", "0"]);
  });

  it("are only the highest and the last of many bars", () => {
    expect(numbersOf([5, 90, ...many(20), 7])).toEqual([undefined, "90", ...none(20), "7"]);
  });

  it("leave out the highest of many bars when it is next to the last", () => {
    expect(numbersOf([...many(20), 90, 7])).toEqual([...none(21), "7"]);
  });

  it("tell a gap from 0 among many bars, because neither has a bar", () => {
    expect(numbersOf([undefined, 0, ...many(20), 7]).slice(0, 2)).toEqual(["–", "0"]);
  });
});
