import React, { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { COLORS, Card, SectionTitle, Th, Td, inputStyle, Badge } from "../ui.jsx";

const ROLES = [
  ["admin", "Admin – everything"],
  ["finance_manager", "Finance manager – finance, HR, projects, stock, jobs"],
  ["project_manager", "Project manager – projects, quotes, contractors, jobs"],
  ["estimator", "Estimator – quotes, steel costing, documents"],
  ["workshop_supervisor", "Workshop supervisor – job cards, stock (view), assets"],
  ["store_controller", "Store controller – stock, assets"],
  ["employee", "Employee – own timesheet and payslips"],
  ["contractor", "Contractor – project list only"],
  ["kiosk", "Kiosk – the workshop clock phone only"],
];

export default function UsersModule({ myId }) {
  const [users, setUsers] = useState([]);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  async function load() {
    const { data, error } = await supabase.from("profiles").select("*");
    if (error) setMsg("Could not load users: " + error.message + " — has the Phase 6 SQL been run?"); else setUsers(data || []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);
  async function setRole(u, role) {
    if (u.id === myId && role !== "admin" && !window.confirm("You are changing YOUR OWN role. You will lose admin access. Continue?")) return;
    const { error } = await supabase.from("profiles").update({ role }).eq("id", u.id);
    if (error) setMsg("Could not change the role: " + error.message); else { setMsg("Role updated. The person must refresh the app to see the change."); load(); }
  }
  if (loading) return <Card>Loading users…</Card>;
  return (
    <Card>
      <SectionTitle sub="Everyone who has an account in your Supabase project. Add new people in Supabase > Authentication > Users (they appear here after their first sign-in), then choose their role.">Users & roles</SectionTitle>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 10, padding: "8px 12px", fontSize: 13, marginBottom: 12 }}>{msg}</div>}
      <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr><Th>User</Th><Th>Role</Th></tr></thead>
        <tbody>{users.map(u => <tr key={u.id}><Td><b>{u.email || u.full_name || u.name || u.id}</b>{u.id === myId && <> <Badge color={COLORS.green}>you</Badge></>}<br /><small style={{ color: COLORS.textMute }}>{u.id}</small></Td>
          <Td><select style={{ ...inputStyle, width: "auto", minWidth: 320 }} value={String(u.role || "").toLowerCase().replace(/[\s-]+/g, "_")} onChange={e => setRole(u, e.target.value)}>{!ROLES.some(r => r[0] === String(u.role || "").toLowerCase().replace(/[\s-]+/g, "_")) && <option value={u.role || ""}>{u.role || "(none)"}</option>}{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Td></tr>)}</tbody>
      </table></div>
      <div style={{ fontSize: 12, color: COLORS.textMute, marginTop: 12 }}>For the <b>Employee</b> role, the person's e-mail address must match the e-mail saved on their record in HR &amp; Payroll &gt; Employees. That is how “My work” finds their own timesheet and payslips.</div>
    </Card>
  );
}
