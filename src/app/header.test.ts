import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { Role } from "@/people/permissions";
import { Header } from "./header";

it.each<[Role, boolean]>([
  [{ role: "administrator" }, true],
  [{ role: "approver" }, true],
  [{ role: "owner", productId: 1 }, false],
  [{ role: "member", productId: 1 }, false],
])("%j sees Products in the menu: %s", (role, seesProducts) => {
  const signedIn = { name: "Ann", roles: [role], current: "Review" as const };
  const header = renderToStaticMarkup(createElement(Header, { signedIn }));

  expect(header).toContain("/dashboard");
  expect(header.includes("/products")).toBe(seesProducts);
});
