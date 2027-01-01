// Role -> which tabs a user can see. The database (RLS in supabase/phase1.sql) enforces the same rules on the server,
// so hiding a tab here is for convenience; the real protection is in Supabase.
export const ALL_TABS = ["dashboard", "transactions", "quotes", "invoices", "statements", "clients", "reports", "projects", "costing", "steel", "prefab", "contractors", "stock", "assets", "jobs", "jobcosting", "purchasing", "letters", "documents", "email", "bank", "hr", "branding", "users", "mywork"];

const FINANCE = ["dashboard", "transactions", "quotes", "invoices", "statements", "clients", "reports", "projects", "costing", "contractors", "stock", "assets", "jobs", "jobcosting", "purchasing", "letters", "documents", "email", "bank", "hr"];

const ROLE_TABS = {
  admin: ALL_TABS.filter(t => t !== "mywork"),
  finance_manager: FINANCE,
  project_manager: ["quotes", "clients", "projects", "costing", "steel", "prefab", "contractors", "stock", "assets", "jobs", "jobcosting", "purchasing", "letters", "documents", "email"],
  estimator: ["quotes", "clients", "projects", "costing", "steel", "prefab", "jobs", "documents", "email"],

  workshop_supervisor: ["projects", "jobs", "stock", "assets", "documents", "email"],
  store_controller: ["projects", "stock", "assets", "jobs"],
  contractor: ["projects"],
  kiosk: [],
  employee: ["mywork", "projects"],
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
  if (mod === "steel" || mod === "prefab") return ["finance_manager", "project_manager", "estimator"].includes(r);
  if (mod === "contractors") return ["finance_manager", "project_manager"].includes(r);
  if (mod === "letters") return ["finance_manager", "project_manager"].includes(r);
  if (mod === "purchasing") return ["finance_manager", "project_manager"].includes(r);
  if (mod === "jobcosting") return ["finance_manager", "project_manager"].includes(r);
  if (mod === "bank") return r === "finance_manager";
  if (mod === "email") return r === "finance_manager";
  if (mod === "jobs") return ["finance_manager", "project_manager", "workshop_supervisor"].includes(r);
  if (mod === "documents") return ["finance_manager", "project_manager", "estimator", "workshop_supervisor"].includes(r);
  if (mod === "stock") return ["finance_manager", "store_controller"].includes(r);
  if (mod === "assets") return ["finance_manager", "workshop_supervisor"].includes(r);
  if (mod === "projects") return ["finance_manager", "project_manager", "estimator"].includes(r);
  return false;
}
