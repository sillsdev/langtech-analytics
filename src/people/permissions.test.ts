import { describe, expect, it } from "vitest";
import {
  mayApproveInside,
  mayApproveOutside,
  mayManage,
  maySeeDrafts,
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
    // roles, sees drafts, approves inside, approves outside, manages
    ["staff without a role", staff, false, false, false, false],
    ["a team member", member, true, false, false, false],
    ["an owner", owner, true, true, false, false],
    ["an approver", approver, true, true, true, false],
    ["an administrator", administrator, true, false, false, true],
  ])("%s", (_, roles, drafts, inside, outside, manage) => {
    expect(maySeeDrafts(roles, maple)).toBe(drafts);
    expect(mayApproveInside(roles, maple)).toBe(inside);
    expect(mayApproveOutside(roles)).toBe(outside);
    expect(mayManage(roles)).toBe(manage);
  });

  it.each([
    ["a team member", member, false, false],
    ["an owner", owner, false, false],
    ["an approver", approver, true, true],
    ["an administrator", administrator, true, false],
  ])("%s, with another product", (_, roles, drafts, inside) => {
    expect(maySeeDrafts(roles, birch)).toBe(drafts);
    expect(mayApproveInside(roles, birch)).toBe(inside);
  });
});

it("someone with two roles may do what either of them allows", () => {
  const roles = [...owner, ...administrator];

  expect(mayApproveInside(roles, maple)).toBe(true);
  expect(mayManage(roles)).toBe(true);
});
