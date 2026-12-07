import React, { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { periodDates, inPeriod, periodText } from "./overtime.js";
import { COLORS, Card, SectionTitle, StatBlock, Button, Th, Td, inputStyle, fmtMoney, toNum } from "../ui.jsx";

const n = toNum;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dim = p => { const [y, m] = p.split("-").map(Number); return new Date(y, m, 0).getDate(); };

// Employee self-service: own timesheet + own finalised payslips. The database only returns the employee's own rows.
export default function MyWorkModule({ userEmail, onPrint }) {
  const now = new Date();
  const [period, setPeriod] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  const [emp, setEmp] = useState(null);
  const [sheets, setSheets] = useState([]);
  const [slips, setSlips] = useState([]);
  const [runs, setRuns] = useState([]);
  const [vals, setVals] = useState({});
  const [sd, setSd] = useState(26);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    const ps = await supabase.from("payroll_settings").select("period_start_day").limit(1).maybeSingle(); if (ps.data?.period_start_day) setSd(ps.data.period_start_day);
    const e = await supabase.from("employees").select("*").limit(1);
    const me = e.data?.[0] || null;
    setEmp(me);
    if (me) {
      const [t, p, r] = await Promise.all([supabase.from("timesheets").select("*").eq("employee_id", me.id), supabase.from("payslips").select("*").eq("employee_id", me.id), supabase.from("payroll_runs").select("*")]);
      setSheets(t.data || []); setSlips(p.data || []); setRuns(r.data || []);
    }
    setLoading(false);
  }
  useEffect(() => { load(); }, []);
  useEffect(() => { const v = {}; sheets.filter(x => inPeriod(x.work_date, period, sd)).forEach(x => { v[x.work_date] = String(x.qty); }); setVals(v); }, [sheets, period, sd]);

  const days = periodDates(period, sd);
  const unit = emp?.pay_type === "daily" ? "Days" : "Hours";
  const total = Object.values(vals).reduce((s, v) => s + n(v), 0);
  async function save() {
    const rows = days.filter(d => n(vals[d]) > 0).map(d => ({ employee_id: emp.id, work_date: d, qty: n(vals[d]), note: "" }));
    if (rows.length) { const r = await supabase.from("timesheets").upsert(rows, { onConflict: "employee_id,work_date" }); if (r.error) { setMsg("Save failed: " + r.error.message); return; } }
    for (const d of days.filter(d => !n(vals[d]) && sheets.some(s => s.work_date === d))) await supabase.from("timesheets").delete().eq("employee_id", emp.id).eq("work_date", d);
    setMsg("Timesheet saved."); load();
  }
  if (loading) return <Card>Loading…</Card>;
  if (!emp) return <Card><SectionTitle>My work</SectionTitle><div style={{ fontSize: 13, color: COLORS.textMute }}>No employee record matches {userEmail || "your e-mail"}. Ask the office to put your e-mail address on your employee record (HR &amp; Payroll &gt; Employees).</div></Card>;
  const runOf = id => runs.find(r => r.id === id);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 10, padding: "8px 12px", fontSize: 13 }}>{msg}</div>}
      <Card>
        <SectionTitle sub={`${emp.full_name}${emp.job_title ? " · " + emp.job_title : ""}`}>My timesheet</SectionTitle>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
          <input type="month" style={{ ...inputStyle, width: 170 }} value={period} onChange={e => setPeriod(e.target.value)} />
          <StatBlock label={`${unit} this month`} value={String(Math.round(total * 100) / 100)} />
          <Button onClick={save}>Save timesheet</Button>
        </div>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><Th>Date</Th><Th>Day</Th><Th right>{unit}</Th></tr></thead>
          <tbody>{days.map(d => { const dow = new Date(`${d}T12:00:00`).getDay(); return <tr key={d} style={{ background: dow === 0 || dow === 6 ? COLORS.paperDark : "transparent" }}><Td><span className="ledger-mono">{d}</span></Td><Td>{DOW[dow]}</Td><Td right><input inputMode="decimal" style={{ ...inputStyle, width: 80, textAlign: "right", padding: "4px 6px" }} value={vals[d] ?? ""} onChange={e => setVals({ ...vals, [d]: e.target.value })} /></Td></tr>; })}</tbody></table></div>
      </Card>
      <Card>
        <SectionTitle sub="Shown once the office has finalised the month.">My payslips</SectionTitle>
        <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><Th>Month</Th><Th right>Gross</Th><Th right>Net pay</Th><Th></Th></tr></thead>
          <tbody>{slips.map(s => { const r = runOf(s.run_id); const [y, m] = String(r?.period || "").split("-"); const label = r ? `${MONTHS[(+m || 1) - 1]} ${y}` : "—"; return <tr key={s.id}><Td>{label}</Td><Td right>{fmtMoney(s.gross)}</Td><Td right><b>{fmtMoney(s.net)}</b></Td><Td><Button variant="secondary" style={{ padding: "3px 12px" }} onClick={() => onPrint({ type: "payslip", payload: { period: label, line: s, employee: emp } })}>Print</Button></Td></tr>; })}
            {!slips.length && <tr><Td><span style={{ color: COLORS.textMute }}>No payslips yet.</span></Td></tr>}</tbody></table>
      </Card>
    </div>
  );
}
