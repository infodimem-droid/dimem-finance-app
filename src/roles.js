// Role -> which tabs a user can see. The database (RLS in supabase/phase1.sql) enforces the same rules on the server,
// so hiding a tab here is for convenience; the real protection is in Supabase.
export const ALL_TABS = ["dashboard", "transactions", "quotes", "invoices", "statements", "clients", "reports", "projects", "steel", "contractors", "hr", "branding"];

const FINANCE = ["dashboard", "transactions", "quotes", "invoices", "statements", "clients", "reports", "projects", "contractors", "hr"];

const ROLE_TABS = {
  admin: ALL_TABS,
  finance_manager: FINANCE,
  project_manager: ["quotes", "clients", "projects", "steel", "contractors"],
  estimator: ["quotes", "clients", "projects", "steel"],
  // Roles for the later phases: they only see the shared project list for now
  workshop_supervisor: ["projects"],
  store_controller: ["projects"],
  contractor: ["projects"],
  employee: ["projects"],
};

export function normaliseRole(role) {
  return String(role || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}
export function tabsForRole(role) {
  return ROLE_TABS[normaliseRole(role)] || ["projects"];
}
// Can this role change data in the module (vs. read only)?
export function canEditModule(role, mod) {
  const r = normaliseRole(role);
  if (r === "admin") return true;
  if (mod === "hr") return r === "finance_manager";
  if (mod === "branding") return false; // admin only
  if (mod === "steel") return ["finance_manager", "project_manager", "estimator"].includes(r);
  if (mod === "contractors") return ["finance_manager", "project_manager"].includes(r);
  if (mod === "projects") return ["finance_manager", "project_manager", "estimator"].includes(r);
  return false;
}
