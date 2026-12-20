// Per-person action permissions: one place to ask "may this person do <action>?". Admin and Super admin may do every action;
// a plain user only the keys the backend lists in /access/me `actions`. Hidden by default (an unknown key is false for a plain user).
export type ActionKey = "give-cash-discount" | "use-treasuries" | "create-sales-draft" | "complete-sales-draft" | "confirm-taslem" | "change-invoice-branch" | "sales-manual-price" | "delete-records";
export const ACTIONS: readonly ActionKey[] = ["give-cash-discount", "use-treasuries", "create-sales-draft", "complete-sales-draft", "confirm-taslem", "change-invoice-branch", "sales-manual-price", "delete-records"];
export const BUSINESS_ROLES = ["accountant", "call_center", "branch_sales", "call_center_admin", "branch_sales_manager", "pricing_specialist"] as const;
/** The business roles that work on the Sales desk drafts of every user and every branch (owner, 2026-11-25). Keep in step with DESK_WIDE_ROLES of the backend (hand-over-rule.ts). */
export const DESK_WIDE_ROLES = ["accountant", "call_center_admin", "branch_sales_manager"] as const;
export const isDeskWideRole = (role: string | null | undefined): boolean => !!role && (DESK_WIDE_ROLES as readonly string[]).includes(role);

/** The business role to name beside the user type: only a plain user has one, and only a role this screen knows has a name. */
export const businessRoleOf = (me: { userType?: string; businessRole?: string | null } | null | undefined): (typeof BUSINESS_ROLES)[number] | null =>
  me?.userType === "user" ? (BUSINESS_ROLES.find((role) => role === me.businessRole) ?? null) : null;

/** The call center makes no counter sale (بيع), only تسليم, توصيل and حجز (owner, 2026-12-01). Keep in step with saleTypeRefused of the backend. */
export const noCounterSale = (me: { userType?: string; businessRole?: string | null } | null | undefined): boolean => businessRoleOf(me) === "call_center";

/** The call center takes no cash (owner, 2026-12-03): its customers pay by bank transfer, InstaPay or Visa. Keep in step with cashRefused of the backend. */
export const noCashPay = (me: { userType?: string; businessRole?: string | null } | null | undefined): boolean => businessRoleOf(me) === "call_center";

export const hasAction = (me: { userType?: string; actions?: string[] } | null | undefined, key: string): boolean =>
  !!me && (me.userType === "admin" || me.userType === "super_admin" || (me.actions ?? []).includes(key));
