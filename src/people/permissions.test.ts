import { describe, expect, it } from "vitest";
import {
  mayApproveInside,
  mayApproveOutside,
  mayManage,
  maySeeFigures,
  type Role,
} from "./permissions";

const maple = 1;
const birch = 2;

const staff: Role[] = [];
const member: Role[] = [{ role: "member", productId: maple }];
const owner: Role[] = [{ role: "owner", productId: maple }];
const approver: Role[] = [{ role: "approver" }];
const administrator: Role[] = [{ role: "administrator" }];

describe("what each role may do", () => {
  it.each([
    // roles, sees figures, approves inside, approves outside, manages
    ["staff without a role", staff, false, false, false, false],
    ["a team member", member, true, false, false, false],
    ["an owner", owner, true, true, false, false],
    ["an approver", approver, true, true, true, false],
    ["an administrator", administrator, true, false, false, true],
  ])("%s", (_, roles, figures, inside, outside, manage) => {
    expect(maySeeFigures(roles, maple)).toBe(figures);
    expect(mayApproveInside(roles, maple)).toBe(inside);
    expect(mayApproveOutside(roles)).toBe(outside);
    expect(mayManage(roles)).toBe(manage);
  });

  it.each([
    ["a team member", member, false, false],
    ["an owner", owner, false, false],
    ["an approver", approver, true, true],
    ["an administrator", administrator, true, false],
  ])("%s, with another product", (_, roles, figures, inside) => {
    expect(maySeeFigures(roles, birch)).toBe(figures);
    expect(mayApproveInside(roles, birch)).toBe(inside);
  });
});

it("someone with two roles may do what either of them allows", () => {
  const roles = [...owner, ...administrator];

  expect(mayApproveInside(roles, maple)).toBe(true);
  expect(mayManage(roles)).toBe(true);
});
