import { describe, expect, it } from "vitest";
import {
  mayChangeSettings,
  mayApproveAsOwner,
  mayApproveAsDepartment,
  mayManage,
  mayReopen,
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
    // roles, sees figures, approves as owner, approves as department and reopens, manages, settings
    ["staff without a role", staff, false, false, false, false, false],
    ["a team member", member, true, false, false, false, false],
    ["an owner", owner, true, true, false, false, false],
    ["an approver", approver, true, true, true, false, true],
    ["an administrator", administrator, true, false, false, true, true],
  ])("%s", (_, roles, figures, asOwner, asDepartment, manage, settings) => {
    expect(maySeeFigures(roles, maple)).toBe(figures);
    expect(mayApproveAsOwner(roles, maple)).toBe(asOwner);
    expect(mayApproveAsDepartment(roles)).toBe(asDepartment);
    expect(mayReopen(roles)).toBe(asDepartment);
    expect(mayManage(roles)).toBe(manage);
    expect(mayChangeSettings(roles)).toBe(settings);
  });

  it.each([
    ["a team member", member, false, false],
    ["an owner", owner, false, false],
    ["an approver", approver, true, true],
    ["an administrator", administrator, true, false],
  ])("%s, with another product", (_, roles, figures, asOwner) => {
    expect(maySeeFigures(roles, birch)).toBe(figures);
    expect(mayApproveAsOwner(roles, birch)).toBe(asOwner);
  });
});

it("someone with two roles may do what either of them allows", () => {
  const roles = [...owner, ...administrator];

  expect(mayApproveAsOwner(roles, maple)).toBe(true);
  expect(mayManage(roles)).toBe(true);
});
