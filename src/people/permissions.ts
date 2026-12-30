/** What someone may do here, for the whole system or for one product. It isn't their job title. */
export type Role =
  { role: "administrator" | "approver" } | { role: "owner" | "member"; productId: number };

/** Whether someone may see the figures of a product that nobody has approved yet. */
export const maySeeDrafts = (roles: Role[], productId: number) =>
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

/** Whether someone may approve the figures of a product for use inside the organization. */
export const mayApproveInside = (roles: Role[], productId: number) =>
  roles.some(
    (role) =>
      // For any product, so that the work goes on when an owner is away.
      role.role === "approver" || (role.role === "owner" && role.productId === productId),
  );

/** Whether someone may approve figures for use outside the organization. */
export const mayApproveOutside = (roles: Role[]) => roles.some(({ role }) => role === "approver");

/** Whether someone may manage roles, products and tokens. */
export const mayManage = (roles: Role[]) => roles.some(({ role }) => role === "administrator");
