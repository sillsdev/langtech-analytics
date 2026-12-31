/** What someone may do here, for the whole system or for one product. It isn't their job title. */
export type Role =
  { role: "administrator" | "approver" } | { role: "owner" | "member"; productId: number };

/** Whether someone may see the figures of a product, approved or not. */
export const maySeeFigures = (roles: Role[], productId: number) =>
  roles.some((role) => {
    switch (role.role) {
      case "administrator":
      case "approver":
        return true;
      case "owner":
      case "member":
        return role.productId === productId;
    }
  });

/** Whether someone may say that the figures of a product are ready for the department to check. */
export const mayApproveAsOwner = (roles: Role[], productId: number) =>
  roles.some(
    (role) =>
      // For any product, so that the work goes on when an owner is away.
      role.role === "approver" || (role.role === "owner" && role.productId === productId),
  );

/** Whether someone may approve figures for people without a role, such as outside the organization. */
export const mayApproveAsDepartment = (roles: Role[]) =>
  roles.some(({ role }) => role === "approver");

/** Whether someone may let figures change that the department approved. */
export const mayReopen = (roles: Role[]) => roles.some(({ role }) => role === "approver");

/** Whether someone may say which metrics a product has to send. */
export const mayChangeSettings = (roles: Role[]) =>
  roles.some(({ role }) => role === "administrator" || role === "approver");

/** Whether someone may manage roles, products, tokens and metrics. */
export const mayManage = (roles: Role[]) => roles.some(({ role }) => role === "administrator");
