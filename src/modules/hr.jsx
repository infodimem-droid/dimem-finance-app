import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { FilterBar, EMPTY_FILTER, applyFilter, COLORS, Card, SectionTitle, StatBlock, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, todayISO, toNum, downloadCSV, stable} from "../ui.jsx";
import { calcPayslip, DEFAULT_SETTINGS, DEFAULT_PAYE, round2, taxYearOf, taxYearPeriods, slipCodes, sumCodes, CODE_NAMES } from "./payrollCalc.js";
import { Employees, EmployerDetails, ItemsEditor } from "./hrEmployees.jsx";
import { ReportsTab } from "./paydocs.jsx";
import { leaveBalance } from "./payrollDocs.js";
import { dayKind, KIND_TAG, splitTimesheet, monthRows, periodDates, periodText, inPeriod, cleanStartDay } from "./overtime.js";
import { Deductions, dueDeductions } from "./hrDeductions.jsx";
import ClockTab from "./clock.jsx";

const CATEGORIES = { "Permanent Employee": "Permanent Employee", "Temporary/project-based Employee": "Temporary/project-based Employee", "Casual Employee": "Casual Employee" };
const PAY_TYPES = { monthly: "Monthly salary", daily: "Daily rate", hourly: "Hourly rate" };
const UNIT_LABEL = { monthly: "Months", daily: "Days worked", hourly: "Hours worked" };
const PAYE_MODES = { none: "No PAYE (below tax threshold)", auto: "Calculate PAYE automatically", manual: "Fixed PAYE amount" };
const AGE_GROUPS = { under65: "Under 65", over65: "65 and older", over75: "75 and older" };
const LEAVE_KINDS = ["Annual", "Sick", "Family responsibility", "Maternity / parental", "Unpaid", "Other"];
const n = toNum;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const periodLabel = p => { const [y, m] = String(p).split("-"); return `${MONTHS[(Number(m) || 1) - 1]} ${y}`; };

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const daysIn = period => { const [y, m] = period.split("-").map(Number); return new Date(y, m, 0).getDate(); };
const lastWorkday = period => { const [y, m] = period.split("-").map(Number); const d = new Date(Date.UTC(y, m, 0)); while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
const extraCols = (c, items) => ({ items, taxable: c.taxable, nontax: c.nontax, fringe: c.fringe, ret_ee: c.ret_ee, ret_er: c.ret_er, med_ee: c.med_ee, med_er: c.med_er, med_credit: c.med_credit, item_ded: c.item_ded });
const iso = (period, d) => `${period}-${String(d).padStart(2, "0")}`;

export default function HRModule({ canEdit, addTransaction, onPrint, onSend, userEmail }) {
  const [view, setView] = useState("employees");
  const [employees, setEmployees] = useState([]);
  const [leave, setLeave] = useState([]);
  const [runs, setRuns] = useState([]);
  const [settings, setSettings] = useState(null);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [openRun, setOpenRun] = useState(null);
  const [sheets, setSheets] = useState([]);
  const [employer, setEmployer] = useState({});
  const [holidays, setHolidays] = useState([]);
  const [deds, setDeds] = useState([]);
  const [dedHist, setDedHist] = useState([]);
  const [projects, setProjects] = useState([]);

  async function load() {
    const er = await supabase.from("employer_details").select("*").eq("id", 1).maybeSingle();
    if (!er.error) setEmployer(er.data || {});
    const [ph, dd, dh, pj] = await Promise.all([supabase.from("public_holidays").select("*").order("hdate"), supabase.from("employee_deductions").select("*").order("created_at", { ascending: false }), supabase.from("deduction_history").select("*").order("period", { ascending: false }), supabase.from("projects").select("id,name,code,client_name")]);
    if (!ph.error) setHolidays(ph.data || []);
    if (!dd.error) setDeds(dd.data || []);
    if (!dh.error) setDedHist(dh.data || []);
    if (!pj.error) setProjects(pj.data || []);
    const ts = await supabase.from("timesheets").select("*").order("work_date");
    if (!ts.error) setSheets(ts.data || []);
    const [a, b, c, d] = await Promise.all([
      supabase.from("employees").select("*").order("full_name"),
      supabase.from("leave_records").select("*").order("start_date", { ascending: false }),
      supabase.from("payroll_runs").select("*").order("period", { ascending: false }),
      supabase.from("payroll_settings").select("*").limit(1).maybeSingle(),
    ]);
    const err = a.error || b.error || c.error || d.error;
    if (err) setMsg("Could not load HR data: " + err.message + " — has the Phase 2 SQL been run?");
    else { setEmployees(a.data); setLeave(b.data); setRuns(c.data); setSettings(d.data ? { ...DEFAULT_SETTINGS, ...d.data, paye: d.data.paye || DEFAULT_PAYE } : null); }
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  const eff = settings || DEFAULT_SETTINGS;
  const holidaySet = useMemo(() => new Set(holidays.map(x => String(x.hdate).slice(0, 10))), [holidays]);
  const tabs = [["employees", "Employees"], ["leave", "Leave"], ["timesheet", "Timesheets"], ["clock", "Workshop clock"], ["payroll", "Payroll"], ["deductions", "Deductions"], ["reports", "Reports & SARS"], ["employer", "Employer"], ["settings", "Payroll settings"]];

  if (loading) return <Card>Loading HR…</Card>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {tabs.map(([k, l]) => <button key={k} onClick={() => { setView(k); setOpenRun(null); }} className="ledger-btn" style={{ border: `1px solid ${view === k ? COLORS.brass : COLORS.line}`, background: view === k ? COLORS.brass : COLORS.field, color: view === k ? COLORS.onAccent : COLORS.ink, borderRadius: 999, padding: "7px 18px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>{l}</button>)}
      </div>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 10, padding: "8px 12px", fontSize: 13, display: "flex", justifyContent: "space-between" }}><span>{msg}</span><button onClick={() => setMsg(null)} style={{ border: 0, background: "none", cursor: "pointer" }}>✕</button></div>}
      {view === "employees" && <Employees employees={employees} canEdit={canEdit} reload={load} setMsg={setMsg} />}
      {view === "leave" && <Leave employees={employees} leave={leave} canEdit={canEdit} reload={load} setMsg={setMsg} />}
      {view === "timesheet" && <Timesheets employees={employees} sheets={sheets} holidays={holidaySet} projects={projects} settings={eff} canEdit={canEdit} reload={load} setMsg={setMsg} onPrint={onPrint} />}
      {view === "clock" && <ClockTab employees={employees} canEdit={canEdit} reload={load} setMsg={setMsg} />}
      {view === "payroll" && (openRun
        ? <RunDetail run={runs.find(r => r.id === openRun)} sheets={sheets} holidays={holidaySet} projects={projects} deds={deds} employees={employees} settings={eff} canEdit={canEdit} onBack={() => { setOpenRun(null); load(); }} addTransaction={addTransaction} onPrint={onPrint} onSend={onSend} setMsg={setMsg} reload={load} leaveRecs={leave} />
        : <RunList runs={runs} sheets={sheets} holidays={holidaySet} deds={deds} dedHist={dedHist} employees={employees} settings={eff} canEdit={canEdit} onOpen={setOpenRun} reload={load} setMsg={setMsg} />)}
      {view === "deductions" && <Deductions employees={employees} deds={deds} hist={dedHist} runs={runs} canEdit={canEdit} reload={load} setMsg={setMsg} onPrint={onPrint} />}
      {view === "reports" && <ReportsTab deds={deds} hist={dedHist} employees={employees} leave={leave} runs={runs} employer={employer} settings={eff} canEdit={canEdit} onPrint={onPrint} onSend={onSend} setMsg={setMsg} userEmail={userEmail} />}
      {view === "employer" && <EmployerDetails employer={employer} canEdit={canEdit} reload={load} setMsg={setMsg} />}
      {view === "settings" && <PayrollSettings holidays={holidays} settings={eff} existing={settings} canEdit={canEdit} reload={load} setMsg={setMsg} />}
    </div>
  );
}

function Leave({ employees, leave, canEdit, reload, setMsg }) {
  const blank = { employee_id: employees[0]?.id || "", kind: "Annual", start_date: todayISO(), end_date: todayISO(), days: 1, note: "" };
  const [f, setF] = useState(blank);
  const year = new Date().getFullYear();
  const byEmp = useMemo(() => employees.map(emp => {
    const mine = leave.filter(l => l.employee_id === emp.id && String(l.start_date).startsWith(String(year)));
    const sum = k => mine.filter(l => l.kind === k).reduce((s, l) => s + n(l.days), 0);
    return { emp, annual: sum("Annual"), sick: sum("Sick"), other: mine.reduce((s, l) => s + n(l.days), 0) - sum("Annual") - sum("Sick") };
  }), [employees, leave]);
  async function add() {
    if (!f.employee_id) { setMsg("Choose an employee."); return; }
    const { error } = await supabase.from("leave_records").insert({ employee_id: f.employee_id, kind: f.kind, start_date: f.start_date, end_date: f.end_date, days: n(f.days), note: f.note });
    if (error) setMsg("Save failed: " + error.message); else { setF({ ...blank, employee_id: f.employee_id }); reload(); }
  }
  async function del(l) { if (!window.confirm("Delete this leave entry?")) return; await supabase.from("leave_records").delete().eq("id", l.id); reload(); }
  const name = id => employees.find(x => x.id === id)?.full_name || "";
  return (
    <>
      <Card>
        <SectionTitle sub={`Days taken in ${year}`}>Leave summary</SectionTitle>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><Th>Employee</Th><Th right>Annual</Th><Th right>Sick</Th><Th right>Other</Th></tr></thead>
          <tbody>{byEmp.map(r => <tr key={r.emp.id}><Td>{r.emp.full_name}</Td><Td right>{r.annual}</Td><Td right>{r.sick}</Td><Td right>{r.other}</Td></tr>)}{!byEmp.length && <tr><Td><span style={{ color: COLORS.textMute }}>Add employees first.</span></Td></tr>}</tbody>
        </table></div>
      </Card>
      {canEdit && employees.length > 0 && (
        <Card>
          <SectionTitle>Record leave</SectionTitle>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
            <div style={{ flex: "1 1 200px" }}><Label>Employee</Label><select style={inputStyle} value={f.employee_id} onChange={e => setF({ ...f, employee_id: e.target.value })}>{employees.map(x => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select></div>
            <div style={{ flex: "1 1 160px" }}><Label>Type</Label><select style={inputStyle} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>{LEAVE_KINDS.map(k => <option key={k}>{k}</option>)}</select></div>
            <div style={{ flex: "1 1 140px" }}><Label>From</Label><input type="date" style={inputStyle} value={f.start_date} onChange={e => setF({ ...f, start_date: e.target.value })} /></div>
            <div style={{ flex: "1 1 140px" }}><Label>To</Label><input type="date" style={inputStyle} value={f.end_date} onChange={e => setF({ ...f, end_date: e.target.value })} /></div>
            <div style={{ flex: "1 1 90px" }}><Label>Days</Label><input style={inputStyle} value={f.days} onChange={e => setF({ ...f, days: e.target.value })} /></div>
            <div style={{ flex: "2 1 200px" }}><Label>Note</Label><input style={inputStyle} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></div>
            <Button onClick={add}>Add</Button>
          </div>
        </Card>
      )}
      <Card>
        <SectionTitle>Leave records</SectionTitle>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><Th>Employee</Th><Th>Type</Th><Th>From</Th><Th>To</Th><Th right>Days</Th><Th>Note</Th><Th></Th></tr></thead>
          <tbody>{leave.map(l => <tr key={l.id}><Td>{name(l.employee_id)}</Td><Td>{l.kind}</Td><Td>{l.start_date}</Td><Td>{l.end_date}</Td><Td right>{l.days}</Td><Td>{l.note}</Td><Td>{canEdit && <button onClick={() => del(l)} style={{ border: 0, background: "none", color: COLORS.rust, cursor: "pointer" }}>✕</button>}</Td></tr>)}{!leave.length && <tr><Td><span style={{ color: COLORS.textMute }}>No leave recorded.</span></Td></tr>}</tbody>
        </table></div>
      </Card>
    </>
  );
}

// ---------------- Payroll runs ----------------
function RunList({ runs, sheets, holidays, deds, dedHist, employees, settings, canEdit, onOpen, reload, setMsg }) {
  const now = new Date();
  const [period, setPeriod] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  async function create() {
    if (runs.some(r => r.period === period)) { setMsg(`A payroll for ${periodLabel(period)} already exists. Open it from the list.`); return; }
    const active = employees.filter(e => e.status === "Active");
    if (!active.length) { setMsg("Add at least one active employee first."); return; }
    const { data: run, error } = await supabase.from("payroll_runs").insert({ period, status: "draft", pay_date: lastWorkday(period) }).select().single();
    if (error) { setMsg("Could not create payroll: " + error.message); return; }
    const rows = active.map(e => {
      const mr = monthRows(sheets, e.id, period, settings.period_start_day), sp = splitTimesheet(e, mr, holidays);
      const items = (Array.isArray(e.recurring) ? e.recurring : []).map(i => ({ ...i, id: i.id || Math.random().toString(36).slice(2) }));
      dueDeductions(deds, dedHist, e.id, period).forEach(d => items.push(d));
      const c = calcPayslip(e, { ...(e.pay_type !== "monthly" && mr.length ? { units: sp.normalUnits } : {}), overtime: sp.amount, items }, settings);
      return { run_id: run.id, employee_id: e.id, employee_name: e.full_name, pay_type: e.pay_type, rate: e.rate, units: c.units, basic: c.basic, overtime: sp.amount, ot_lines: sp.lines, ot_hours: sp.hours, bonus: 0, allowances: 0, gross: c.gross, paye: c.paye, uif_emp: c.uif_emp, uif_er: c.uif_er, sdl: c.sdl, other_deductions: 0, net: c.net, ...extraCols(c, c.items) };
    });
    const r2 = await supabase.from("payslips").insert(rows);
    if (r2.error) { setMsg("Payslips failed: " + r2.error.message); return; }
    await reload(); onOpen(run.id);
  }
  const [flt, setFlt] = useState(EMPTY_FILTER);
  const shownRuns = applyFilter(runs.map(r => ({ ...r, label: periodLabel(r.period) })), flt, "period", "__none", ["label", "period", "status"]);
  async function del(r) {
    if (r.status === "final" && !window.confirm("This payroll is finalised. Delete it anyway?")) return;
    if (!window.confirm(`Delete the ${periodLabel(r.period)} payroll and all its payslips?`)) return;
    await supabase.from("payroll_runs").delete().eq("id", r.id); reload();
  }
  return (
    <Card>
      <SectionTitle right={canEdit && <div style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="month" style={{ ...inputStyle, width: 170 }} value={period} onChange={e => setPeriod(e.target.value)} /><Button onClick={create}>+ New payroll</Button></div>}>Payroll runs</SectionTitle>
      <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "4px 0 14px", flexWrap: "wrap" }}><span style={{ fontSize: 12, color: COLORS.textMute }}>Find a month:</span><input type="month" style={{ ...inputStyle, width: "auto" }} value={flt.month} onChange={e => setFlt({ ...flt, month: e.target.value })} />{flt.month && <Button variant="secondary" style={{ padding: "6px 14px" }} onClick={() => setFlt(EMPTY_FILTER)}>Clear</Button>}<span style={{ fontSize: 12, color: COLORS.textMute }}>{shownRuns.length} of {runs.length}</span></div>
      <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr><Th>Month</Th><Th>Status</Th><Th right>Gross</Th><Th right>Net pay</Th><Th></Th></tr></thead>
        <tbody>
          {shownRuns.map(r => <RunRow key={r.id} r={r} onOpen={onOpen} onDel={del} canEdit={canEdit} />)}
          {!runs.length && <tr><Td><span style={{ color: COLORS.textMute }}>No payroll yet. Choose a month and click “New payroll”.</span></Td></tr>}
        </tbody>
      </table></div>
    </Card>
  );
}
function RunRow({ r, onOpen, onDel, canEdit }) {
  const [t, setT] = useState(null);
  useEffect(() => { supabase.from("payslips").select("gross,net").eq("run_id", r.id).then(({ data }) => data && setT({ gross: data.reduce((s, x) => s + n(x.gross), 0), net: data.reduce((s, x) => s + n(x.net), 0) })); }, [r.id]);
  return (
    <tr><Td><a href="#open" onClick={e => { e.preventDefault(); onOpen(r.id); }} style={{ color: COLORS.brass, fontWeight: 600 }}>{periodLabel(r.period)}</a></Td><Td><Badge color={r.status === "final" ? COLORS.green : COLORS.brass}>{r.status === "final" ? "Finalised" : "Draft"}</Badge></Td>
      <Td right>{t ? fmtMoney(t.gross) : "…"}</Td><Td right>{t ? fmtMoney(t.net) : "…"}</Td>
      <Td style={{ whiteSpace: "nowrap" }}><Button variant="secondary" style={{ padding: "3px 12px", marginRight: 6 }} onClick={() => onOpen(r.id)}>Open</Button>{canEdit && <Button variant="danger" style={{ padding: "3px 12px" }} onClick={() => onDel(r)}>✕</Button>}</Td></tr>
  );
}

function RunDetail({ run, sheets, holidays, projects, deds, employees, settings, canEdit, onBack, addTransaction, onPrint, onSend, setMsg, reload, leaveRecs }) {
  const [lines, setLines] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [empQ, setEmpQ] = useState("");
  const locked = run.status === "final" || !canEdit;
  const [openItems, setOpenItems] = useState(null);
  const [payDate, setPayDate] = useState(run.pay_date || "");
  async function loadLines() { const { data } = await supabase.from("payslips").select("*").eq("run_id", run.id).order("employee_name"); setLines((data || []).map(x => ({ ...x, items: Array.isArray(x.items) ? x.items : [] }))); setDirty(false); }
  async function savePayDate(v) { setPayDate(v); await supabase.from("payroll_runs").update({ pay_date: v || null }).eq("id", run.id); }
  const setItems = (id, items) => { setLines(ls => ls.map(l => (l.id === id ? recalc({ ...l, items }) : l))); setDirty(true); };
  async function openPayslip(l, send) {
    const ty = taxYearOf(run.period), pers = taxYearPeriods(ty).filter(p => p <= run.period);
    const { data: rs } = await supabase.from("payroll_runs").select("id,period").in("period", pers);
    const ids = (rs || []).map(r => r.id); const per = Object.fromEntries((rs || []).map(r => [r.id, r.period]));
    const { data: ps } = ids.length ? await supabase.from("payslips").select("*").eq("employee_id", l.employee_id).in("run_id", ids) : { data: [] };
    const ytd = (ps || []).filter(x => x.id !== l.id).map(x => ({ ...x, period: per[x.run_id] })).concat([{ ...l, period: run.period }]);
    const emp = employees.find(e => e.id === l.employee_id);
    const target = { type: "payslip", payload: { period: periodLabel(run.period), periodRange: settings.period_start_day > 1 ? periodText(run.period, settings.period_start_day) : "", periodKey: run.period, payDate, line: l, employee: emp, ytd, leave: emp ? leaveBalance(emp, leaveRecs || [], Number(run.period.slice(0, 4)), lastWorkday(run.period)) : null } };
    if (send) onSend({ kind: "payslip", ref: periodLabel(run.period), clientName: l.employee_name, clientEmail: emp?.email || "", project: periodLabel(run.period), printTarget: target, filename: `Payslip ${l.employee_name} ${run.period}` });
    else onPrint(target);
  }
  useEffect(() => { loadLines(); }, [run.id]);

  const recalc = l => {
    const emp = employees.find(e => e.id === l.employee_id) || { pay_type: l.pay_type, rate: l.rate, paye_mode: "none", uif_applies: true };
    const live = { ...emp, rate: l.rate, pay_type: l.pay_type };
    const c = calcPayslip(live, { units: l.units, overtime: l.overtime, bonus: l.bonus, allowances: l.allowances, other_deductions: l.other_deductions, items: l.items || [] }, settings);
    return { ...l, units: l.units, basic: c.basic, gross: c.gross, paye: c.paye, uif_emp: c.uif_emp, uif_er: c.uif_er, sdl: c.sdl, net: c.net, ...extraCols(c, c.items) };
  };
  const edit = (id, f, v) => { setLines(ls => ls.map(l => (l.id === id ? recalc({ ...l, [f]: v, ...(f === "overtime" ? { ot_lines: [], ot_hours: 0 } : {}) }) : l))); setDirty(true); };
  async function save() {
    const results = await Promise.all(lines.map(l => supabase.from("payslips").update({ units: n(l.units), basic: l.basic, overtime: n(l.overtime), bonus: n(l.bonus), allowances: n(l.allowances), gross: l.gross, paye: l.paye, uif_emp: l.uif_emp, uif_er: l.uif_er, sdl: l.sdl, other_deductions: n(l.other_deductions), net: l.net, ot_lines: l.ot_lines || [], ot_hours: n(l.ot_hours), ...extraCols(l, l.items || []) }).eq("id", l.id)));
    const bad = results.find(r => r.error);
    if (bad) setMsg("Save failed: " + bad.error.message); else { setDirty(false); setMsg("Payroll saved."); }
  }
  function fillFromTimesheets() {
    let cnt = 0;
    setLines(ls => ls.map(l => {
      const e = employees.find(x => x.id === l.employee_id);
      const mr = monthRows(sheets, l.employee_id, run.period, settings.period_start_day);
      if (!e || !mr.length) return l;
      const sp = splitTimesheet(e, mr, holidays);
      cnt++; return recalc({ ...l, ...(l.pay_type !== "monthly" ? { units: sp.normalUnits } : {}), overtime: sp.amount, ot_lines: sp.lines, ot_hours: sp.hours });
    }));
    setDirty(true); setMsg(cnt ? `Hours and overtime filled in from the timesheets for ${cnt} employee(s). Check, then Save.` : "No timesheet entries found for this month.");
  }
  async function allocateLabour() {
    if (!window.confirm("Record each employee's labour cost against the projects selected on the timesheets (Job Costing)? Any earlier allocation for this month is replaced.")) return;
    await supabase.from("job_costs").delete().eq("source_ref", `payroll:${run.id}`);
    const rows = [];
    for (const l of lines) {
      const e = employees.find(x => x.id === l.employee_id); if (!e) continue;
      const mr = monthRows(sheets, l.employee_id, run.period, settings.period_start_day).filter(x => x.project_id);
      const byP = {}; mr.forEach(x => { (byP[x.project_id] = byP[x.project_id] || []).push(x); });
      for (const [pid, rs] of Object.entries(byP)) {
        const sp = splitTimesheet(e, rs, holidays), p = projects.find(x => x.id === pid); if (!p) continue;
        const normal = e.pay_type === "monthly" ? 0 : sp.normalUnits * n(e.rate);
        const monthlyHrs = e.pay_type === "monthly" ? rs.reduce((s, x) => s + (dayKind(x.work_date, holidays) === "weekday" ? n(x.qty) : 0), 0) * (sp.rate || 0) : 0;
        const amount = round2(normal + monthlyHrs + sp.amount);
        if (amount > 0) rows.push({ link_type: "project", project_id: pid, client_name: p.client_name || "", project_name: p.name, category: "Labour", description: `Payroll ${periodLabel(run.period)} – ${e.full_name}`, supplier: e.full_name, qty: 1, unit_cost: amount, amount, cost_date: lastWorkday(run.period), source_ref: `payroll:${run.id}` });
      }
    }
    if (!rows.length) { setMsg("No timesheet hours with a project selected for this month."); return; }
    const { error } = await supabase.from("job_costs").insert(rows);
    setMsg(error ? "Allocation failed: " + error.message : `Labour allocated to projects: ${rows.length} cost line(s), ${fmtMoney(rows.reduce((s, r) => s + r.amount, 0))}.`);
  }
  async function finalise() {
    if (dirty) await save();
    if (!window.confirm("Finalise this payroll? It will be locked.")) return;
    const hist = lines.flatMap(l => (l.items || []).filter(i => i.ded_id && n(i.amount) > 0).map(i => ({ deduction_id: i.ded_id, employee_id: l.employee_id, run_id: run.id, period: run.period, amount: n(i.amount) })));
    await supabase.from("deduction_history").delete().eq("run_id", run.id);
    if (hist.length) await supabase.from("deduction_history").insert(hist);
    await supabase.from("payroll_runs").update({ status: "final" }).eq("id", run.id); await reload(); onBack();
  }
  async function reopen() { await supabase.from("deduction_history").delete().eq("run_id", run.id); await supabase.from("payroll_runs").update({ status: "draft" }).eq("id", run.id); await reload(); onBack(); }
  async function postToTransactions() {
    const net = lines.reduce((s, l) => s + n(l.net), 0);
    if (!window.confirm(`Record ${fmtMoney(net)} (total net pay) as a Payroll expense in Transactions?`)) return;
    await addTransaction({ date: todayISO(), type: "expense", method: "bank", category: "Payroll", description: `Payroll ${periodLabel(run.period)} – net pay`, amount: round2(net) });
    setMsg("Net pay recorded in Transactions.");
  }
  if (!lines) return <Card>Loading…</Card>;
  const sum = k => lines.reduce((s, l) => s + n(l[k]), 0);
  const inp = (l, f, w = 80) => <input disabled={locked} style={{ ...inputStyle, width: w, textAlign: "right", padding: "5px 6px" }} value={l[f] ?? ""} onChange={e => edit(l.id, f, e.target.value)} />;
  const exportCsv = () => downloadCSV(`payroll-${run.period}.csv`, [["Employee", "Units", "Basic", "Overtime", "Bonus", "Allowances", "Gross", "PAYE", "UIF employee", "UIF employer", "SDL", "Other deductions", "Net pay"], ...lines.map(l => [l.employee_name, l.units, l.basic, l.overtime, l.bonus, l.allowances, l.gross, l.paye, l.uif_emp, l.uif_er, l.sdl, l.other_deductions, l.net])]);
  const doc = { period: periodLabel(run.period), lines };
  return (
    <>
      <Card>
        <SectionTitle sub={locked && run.status === "final" ? "Finalised – locked" : "Draft – edit the figures, then save"} right={<Button variant="secondary" onClick={onBack}>← All payrolls</Button>}>Payroll – {periodLabel(run.period)}</SectionTitle>
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginBottom: 12 }}>
          <StatBlock label="Gross pay" value={fmtMoney(sum("gross"))} /><StatBlock label="PAYE" value={fmtMoney(sum("paye"))} /><StatBlock label="UIF (emp + employer)" value={fmtMoney(sum("uif_emp") + sum("uif_er"))} /><StatBlock label="Net pay" value={fmtMoney(sum("net"))} color={COLORS.green} />
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}><Label>Pay date</Label><input type="date" disabled={locked} style={{ ...inputStyle, width: 170 }} value={payDate} onChange={e => savePayDate(e.target.value)} /></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!locked && <Button onClick={save}>{dirty ? "Save changes" : "Saved"}</Button>}
          {!locked && <Button variant="secondary" onClick={finalise}>Finalise payroll</Button>}
          {run.status === "final" && canEdit && <Button variant="secondary" onClick={reopen}>Re-open</Button>}
          {!locked && <Button variant="secondary" onClick={fillFromTimesheets}>Fill hours + overtime from timesheets</Button>}
          {canEdit && <Button variant="secondary" onClick={allocateLabour}>Allocate labour to projects</Button>}
          <Button variant="secondary" onClick={() => onPrint({ type: "payrollSummary", payload: doc })}>Print summary</Button>
          <Button variant="secondary" onClick={exportCsv}>Export CSV</Button>
          {canEdit && <Button variant="secondary" onClick={postToTransactions}>Record net pay in Transactions</Button>}
        </div>
      </Card>
      <Card>
        <div style={{ margin: "0 0 12px" }}><input type="search" placeholder="Find an employee…" value={empQ} onChange={e => setEmpQ(e.target.value)} style={{ ...inputStyle, width: 240 }} /></div>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><Th>Employee</Th><Th right>Days/hrs/months</Th><Th right>Basic</Th><Th right>Overtime (R)</Th><Th right>Bonus</Th><Th right>Allowances</Th><Th right>Other deductions</Th><Th right>Gross</Th><Th right>PAYE</Th><Th right>UIF</Th><Th right>Net pay</Th><Th></Th></tr></thead>
          <tbody>
            {lines.filter(l => l.employee_name.toLowerCase().includes(empQ.trim().toLowerCase())).map(l => (
              <React.Fragment key={l.id}><tr><Td><b>{l.employee_name}</b><br /><small style={{ color: COLORS.textMute }}>{PAY_TYPES[l.pay_type]} · {fmtMoney(l.rate)}</small></Td>
                <Td right>{inp(l, "units", 60)}<br /><small style={{ color: COLORS.textMute }}>{UNIT_LABEL[l.pay_type]}</small></Td>
                <Td right>{fmtMoney(l.basic)}</Td><Td right>{inp(l, "overtime")}</Td><Td right>{inp(l, "bonus")}</Td><Td right>{inp(l, "allowances")}</Td><Td right>{inp(l, "other_deductions")}</Td>
                <Td right>{fmtMoney(l.gross)}</Td><Td right>{fmtMoney(l.paye)}</Td><Td right>{fmtMoney(l.uif_emp)}</Td><Td right><b>{fmtMoney(l.net)}</b></Td>
                <Td style={{ whiteSpace: "nowrap" }}><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => setOpenItems(openItems === l.id ? null : l.id)}>Items{(l.items || []).length ? ` (${l.items.length})` : ""}</Button><Button variant="secondary" style={{ padding: "3px 12px" }} onClick={() => openPayslip(l)}>Payslip</Button><Button variant="secondary" style={{ padding: "3px 10px", marginLeft: 4 }} onClick={() => openPayslip(l, true)}>E-mail</Button></Td></tr>
              {openItems === l.id && <tr><td colSpan={12} style={{ padding: "8px 12px", background: COLORS.field }}><div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 6 }}>Extra earnings, allowances, reimbursements, fringe benefits and deductions for {l.employee_name}. Retirement and medical come from the employee record.</div><ItemsEditor items={l.items || []} disabled={locked} onChange={v => setItems(l.id, v)} /></td></tr>}</React.Fragment>
            ))}
          </tbody>
        </table></div>
        <div style={{ fontSize: 12, color: COLORS.textMute, marginTop: 10 }}>Automatic PAYE treats each month's gross pay as if it repeats for 12 months and applies the rebate for the age group. Bonuses and irregular payments may need to be checked with your accountant.</div>
      </Card>
    </>
  );
}

// ---------------- Payroll settings ----------------
function PayrollSettings({ holidays, settings, existing, canEdit, reload, setMsg }) {
  const [s, setS] = useState({ ...settings, payeText: JSON.stringify(settings.paye, null, 2) });
  async function save() {
    let paye;
    try { paye = JSON.parse(s.payeText); if (!Array.isArray(paye.brackets) || !paye.rebates) throw new Error("bad"); } catch (e) { setMsg("The tax table text is not valid. Reset it or fix it."); return; }
    const row = { period_start_day: cleanStartDay(s.period_start_day), uif_emp_pct: n(s.uif_emp_pct), uif_er_pct: n(s.uif_er_pct), uif_cap: n(s.uif_cap), sdl_pct: n(s.sdl_pct), med_credit_main: n(s.med_credit_main), med_credit_extra: n(s.med_credit_extra), ret_cap_pct: n(s.ret_cap_pct), ret_cap_amt: n(s.ret_cap_amt), paye };
    const { error } = existing?.id ? await supabase.from("payroll_settings").update(row).eq("id", existing.id) : await supabase.from("payroll_settings").insert(row);
    if (error) setMsg("Save failed: " + error.message); else { setMsg("Payroll settings saved."); reload(); }
  }
  const F = stable("hr.jsx:F:329", ({ label, f }) => <div style={{ flex: "1 1 170px" }}><Label>{label}</Label><input disabled={!canEdit} style={inputStyle} value={s[f] ?? ""} onChange={e => setS({ ...s, [f]: e.target.value })} /></div>);
  return (
    <Card>
      <SectionTitle sub="Tax rules change every March. The defaults below are the SARS 2026/27 figures — update them each tax year.">Payroll settings</SectionTitle>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 100%" }}><Label>Payroll period starts on day (1 = calendar month)</Label><input data-testid="period-start" disabled={!canEdit} type="number" min="1" max="28" style={{ ...inputStyle, width: 120 }} value={s.period_start_day ?? 26} onChange={e => setS({ ...s, period_start_day: e.target.value })} /><div style={{ fontSize: 12, color: COLORS.textMute, marginTop: 4 }}>With {cleanStartDay(s.period_start_day)}: the {periodText("2026-12", s.period_start_day)} timesheet days make up the December 2026 payroll. A payroll is named after the month in which the period ends. Change this any time — existing payslips are not altered.</div></div>
        <F label="UIF employee %" f="uif_emp_pct" /><F label="UIF employer %" f="uif_er_pct" /><F label="UIF monthly earnings ceiling (R)" f="uif_cap" /><F label="SDL % (0 if payroll under R500 000 a year)" f="sdl_pct" /><F label="Medical credit – main member (R/month)" f="med_credit_main" /><F label="Medical credit – each extra dependant (R/month)" f="med_credit_extra" /><F label="Retirement deduction cap %" f="ret_cap_pct" /><F label="Retirement deduction cap (R/year)" f="ret_cap_amt" />
      </div>
      <div style={{ height: 12 }} /><Label>PAYE tax table (brackets and rebates, annual)</Label>
      <textarea disabled={!canEdit} style={{ ...inputStyle, minHeight: 260, fontFamily: "'IBM Plex Mono', monospace", fontSize: 12 }} value={s.payeText} onChange={e => setS({ ...s, payeText: e.target.value })} />
      <div style={{ height: 12 }} /><div style={{ display: "flex", gap: 8 }}>{canEdit && <Button onClick={save}>Save settings</Button>}{canEdit && <Button variant="secondary" onClick={() => setS({ ...s, payeText: JSON.stringify(DEFAULT_PAYE, null, 2) })}>Reset tax table to 2026/27</Button>}</div>
      <Holidays holidays={holidays} canEdit={canEdit} reload={reload} setMsg={setMsg} />
    </Card>
  );
}
function Holidays({ holidays, canEdit, reload, setMsg }) {
  const [d, setD] = useState(""), [nm, setNm] = useState("");
  async function add() { if (!d) return; const { error } = await supabase.from("public_holidays").upsert({ hdate: d, name: nm || "Public holiday" }); if (error) setMsg("Failed: " + error.message + " — has the Phase 10 SQL been run?"); else { setD(""); setNm(""); reload(); } }
  async function del(x) { await supabase.from("public_holidays").delete().eq("hdate", x.hdate); reload(); }
  return (
    <div style={{ marginTop: 22, borderTop: `1px solid ${COLORS.line}`, paddingTop: 14 }}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>Public holidays (paid at 2× on timesheets)</div>
      <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 8 }}>South African public holidays for 2026 and 2027 are loaded. Add any extra day (e.g. an election day) or remove one.</div>
      {canEdit && <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}><input type="date" style={{ ...inputStyle, width: 160 }} value={d} onChange={e => setD(e.target.value)} /><input style={{ ...inputStyle, width: 240 }} placeholder="Name" value={nm} onChange={e => setNm(e.target.value)} /><Button variant="secondary" onClick={add}>Add holiday</Button></div>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{holidays.map(x => <span key={x.hdate} style={{ border: `1px solid ${COLORS.line}`, borderRadius: 999, padding: "3px 10px", fontSize: 12 }}>{String(x.hdate).slice(0, 10)} · {x.name}{canEdit && <button onClick={() => del(x)} style={{ border: 0, background: "none", color: COLORS.rust, cursor: "pointer", marginLeft: 4 }}>✕</button>}</span>)}</div>
    </div>
  );
}

// ---------------- Printable documents ----------------
export function PayslipDoc({ period, periodRange, periodKey, payDate, line, employee, ytd, leave }) {
  const e = employee || {};
  const items = Array.isArray(line.items) ? line.items : [];
  const cell = { padding: "4px 6px", borderBottom: `1px solid ${COLORS.line}`, fontSize: 11.5 };
  const R = { ...cell, textAlign: "right" };
  const th = { ...cell, color: COLORS.textMute, fontWeight: 600, fontSize: 10.5, textTransform: "uppercase", borderBottom: `2px solid ${COLORS.ink}` };
  const money = v => <span className="ledger-mono">{fmtMoney(v)}</span>;
  const unitWord = line.pay_type === "daily" ? "days" : line.pay_type === "hourly" ? "hrs" : "month";
  const earn = [];
  earn.push({ d: line.pay_type === "monthly" ? "Basic salary" : line.pay_type === "daily" ? "Basic pay (days worked)" : "Basic pay (hours worked)", q: line.pay_type === "monthly" ? "" : `${line.units} ${unitWord}`, r: line.pay_type === "monthly" ? "" : line.rate, a: line.basic, code: "3601" });
  const otl = Array.isArray(line.ot_lines) ? line.ot_lines : [];
  if (otl.length) otl.forEach(o => earn.push({ d: o.label, q: `${o.hours} h`, r: o.rate, a: o.amount, code: "3607" }));
  else if (n(line.overtime) > 0) earn.push({ d: "Overtime", a: line.overtime, code: "3607" });
  if (n(line.bonus) > 0) earn.push({ d: "Bonus", a: line.bonus, code: "3605" });
  if (n(line.allowances) > 0) earn.push({ d: "Allowances", a: line.allowances, code: "3713" });
  items.filter(i => i.kind === "earning").forEach(i => earn.push({ d: i.label, a: i.amount, code: i.code }));
  const reimb = items.filter(i => i.kind === "reimb"), fringe = items.filter(i => i.kind === "fringe");
  const ded = [];
  if (n(line.paye) > 0) ded.push({ d: "PAYE (employees' tax)", a: line.paye, code: "4102" });
  if (n(line.uif_emp) > 0) ded.push({ d: "UIF (employee 1%)", a: line.uif_emp, code: "4141" });
  if (n(line.ret_ee) > 0) ded.push({ d: { pension: "Pension fund", provident: "Provident fund", ra: "Retirement annuity" }[e.retirement_type] || "Retirement fund", a: line.ret_ee, code: e.retirement_type === "provident" ? "4003" : e.retirement_type === "ra" ? "4006" : "4001" });
  if (n(line.med_ee) > 0) ded.push({ d: "Medical scheme (employee)", a: line.med_ee, code: "4005" });
  items.filter(i => i.kind === "deduction").forEach(i => ded.push({ d: i.label, a: i.amount, code: i.code }));
  if (n(line.other_deductions) > 0) ded.push({ d: "Other deductions", a: line.other_deductions });
  const totDed = ded.reduce((s, x) => s + n(x.a), 0);
  const contrib = [["UIF (employer 1%)", line.uif_er], ["SDL (employer)", line.sdl], ["Retirement fund (employer)", line.ret_er], ["Medical scheme (employer)", line.med_er]].filter(x => n(x[1]) > 0);
  // year to date for this tax year
  const ys = Array.isArray(ytd) && ytd.length ? ytd : [line];
  const codes = sumCodes(ys.map(s => slipCodes(s, e)));
  const ytdRows = [["Gross taxable income", codes["3699"]], ["PAYE", codes["4102"]], ["UIF (employee)", ys.reduce((s, x) => s + n(x.uif_emp), 0)], ["Employer contributions", ys.reduce((s, x) => s + n(x.uif_er) + n(x.sdl) + n(x.ret_er) + n(x.med_er), 0)], ["Net pay", ys.reduce((s, x) => s + n(x.net), 0)]];
  const ty = periodKey ? taxYearOf(periodKey) : "";
  const kv = (k, v) => v ? <div style={{ display: "flex", gap: 6, fontSize: 11.5, padding: "1.5px 0" }}><span style={{ color: COLORS.textMute, width: 108, flexShrink: 0 }}>{k}</span><span style={{ fontWeight: 600 }}>{v}</span></div> : null;
  const addr = [e.res_unit, e.res_street, e.res_suburb, e.res_city, e.res_postal_code].filter(Boolean).join(", ");
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <div className="ledger-serif" style={{ fontSize: 22, fontWeight: 700 }}>Payslip</div>
        <div style={{ fontSize: 12, color: COLORS.textMute }}>Pay period: <b style={{ color: COLORS.ink }}>{period}</b>{periodRange ? <> ({periodRange})</> : null}{payDate ? <> · Pay date: <b style={{ color: COLORS.ink }}>{payDate}</b></> : null}</div>
      </div>
      <div style={{ display: "flex", gap: 24, margin: "12px 0 14px", paddingBottom: 10, borderBottom: `1px solid ${COLORS.line}` }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 10, color: COLORS.textMute, textTransform: "uppercase", marginBottom: 2 }}>Employee</div>
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 3 }}>{line.employee_name}</div>
          {kv("Employee no.", e.code)}{kv("Job title", e.job_title)}{kv("Category", e.category)}{kv("ID / passport", e.id_number)}{kv("Income tax no.", e.tax_number)}{kv("Date engaged", e.start_date)}{kv("Address", addr)}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 10, color: COLORS.textMute, textTransform: "uppercase", marginBottom: 2 }}>Pay details</div>
          {kv(line.pay_type === "monthly" ? "Monthly salary" : line.pay_type === "daily" ? "Daily rate" : "Rate per hour", fmtMoney(line.rate))}
          {line.pay_type !== "monthly" && kv(line.pay_type === "daily" ? "Days worked" : "Hours worked", String(line.units))}
          {kv("Hours per week", e.hours_per_week ? String(e.hours_per_week) : "")}{kv("Paid by", e.pay_method || "EFT")}{kv("Bank", e.bank_name)}{kv("Account no.", e.bank_account ? "…" + String(e.bank_account).slice(-4) : "")}{kv("Tax year", ty ? String(ty) : "")}
        </div>
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 12 }}>
        <thead><tr><th style={{ ...th, textAlign: "left" }}>Earnings</th><th style={{ ...th, textAlign: "right" }}>Qty</th><th style={{ ...th, textAlign: "right" }}>Rate</th><th style={{ ...th, textAlign: "right" }}>Amount</th></tr></thead>
        <tbody>
          {earn.map((x, i) => <tr key={i}><td style={cell}>{x.d}</td><td style={R}>{x.q || ""}</td><td style={R}>{x.r ? money(x.r) : ""}</td><td style={R}>{money(x.a)}</td></tr>)}
          <tr><td style={{ ...cell, fontWeight: 700 }} colSpan={3}>Gross pay</td><td style={{ ...R, fontWeight: 700 }}>{money(line.gross)}</td></tr>
          {reimb.map((x, i) => <tr key={"r" + i}><td style={cell} colSpan={3}>{x.label} <small style={{ color: COLORS.textMute }}>(non-taxable)</small></td><td style={R}>{money(x.amount)}</td></tr>)}
        </tbody>
      </table>
      {fringe.length > 0 || n(line.med_er) > 0 || n(line.ret_er) > 0 ? <div style={{ fontSize: 11, color: COLORS.textMute, marginBottom: 10 }}>Taxable fringe benefits / employer-paid benefits included in tax: {fmtMoney(line.fringe)}</div> : null}
      <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 12 }}>
        <thead><tr><th style={{ ...th, textAlign: "left" }}>Deductions</th><th style={{ ...th, textAlign: "right" }}>Amount</th></tr></thead>
        <tbody>
          {ded.map((x, i) => <tr key={i}><td style={cell}>{x.d}</td><td style={R}>{money(x.a)}</td></tr>)}
          {!ded.length && <tr><td style={cell} colSpan={2}><span style={{ color: COLORS.textMute }}>No deductions</span></td></tr>}
          <tr><td style={{ ...cell, fontWeight: 700 }}>Total deductions</td><td style={{ ...R, fontWeight: 700 }}>{money(totDed)}</td></tr>
        </tbody>
      </table>
      <div style={{ padding: "12px 14px", background: COLORS.greenSoft, borderRadius: 8, display: "flex", justifyContent: "space-between", fontSize: 16, fontWeight: 700 }}><span>NET PAY</span><span className="ledger-mono">{fmtMoney(line.net)}</span></div>
      <div style={{ display: "flex", gap: 24, marginTop: 14, fontSize: 11 }}>
        {contrib.length > 0 && <div style={{ flex: 1 }}><div style={{ fontWeight: 700, marginBottom: 3 }}>Company contributions (not deducted from pay)</div>{contrib.map(([k, v]) => <div key={k} style={{ display: "flex", justifyContent: "space-between", borderBottom: `1px solid ${COLORS.line}`, padding: "2px 0" }}><span>{k}</span>{money(v)}</div>)}</div>}
        <div style={{ flex: 1 }}><div style={{ fontWeight: 700, marginBottom: 3 }}>Year to date{ty ? ` (tax year ${ty}: Mar ${ty - 1} – Feb ${ty})` : ""}</div>{ytdRows.map(([k, v]) => <div key={k} style={{ display: "flex", justifyContent: "space-between", borderBottom: `1px solid ${COLORS.line}`, padding: "2px 0" }}><span>{k}</span>{money(v || 0)}</div>)}</div>
        {leave && <div style={{ flex: "0 0 150px" }}><div style={{ fontWeight: 700, marginBottom: 3 }}>Leave (days)</div>{[["Annual balance", leave.balance], ["Taken this year", leave.taken], ["Sick taken", leave.sick]].map(([k, v]) => <div key={k} style={{ display: "flex", justifyContent: "space-between", borderBottom: `1px solid ${COLORS.line}`, padding: "2px 0" }}><span>{k}</span><span className="ledger-mono">{v}</span></div>)}</div>}
      </div>
    </div>
  );
}


export function PayrollSummaryDoc({ period, lines }) {
  const sum = k => lines.reduce((s, l) => s + n(l[k]), 0);
  const c = { padding: "4px 6px", borderBottom: `1px solid ${COLORS.line}`, fontSize: 11 };
  const r = { ...c, textAlign: "right" };
  return (
    <div>
      <div className="ledger-serif" style={{ fontSize: 22, fontWeight: 700 }}>Payroll summary</div>
      <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 14 }}>{period}</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>{["Employee", "Gross", "PAYE", "UIF", "Other ded.", "Net pay"].map((h, i) => <th key={h} style={{ ...(i ? r : c), color: COLORS.textMute, fontWeight: 600, textAlign: i ? "right" : "left" }}>{h}</th>)}</tr></thead>
        <tbody>
          {lines.map(l => <tr key={l.id}><td style={c}>{l.employee_name}</td><td style={r}>{fmtMoney(l.gross)}</td><td style={r}>{fmtMoney(l.paye)}</td><td style={r}>{fmtMoney(l.uif_emp)}</td><td style={r}>{fmtMoney(l.other_deductions)}</td><td style={{ ...r, fontWeight: 600 }}>{fmtMoney(l.net)}</td></tr>)}
          <tr><td style={{ ...c, fontWeight: 700 }}>TOTAL</td><td style={{ ...r, fontWeight: 700 }}>{fmtMoney(sum("gross"))}</td><td style={{ ...r, fontWeight: 700 }}>{fmtMoney(sum("paye"))}</td><td style={{ ...r, fontWeight: 700 }}>{fmtMoney(sum("uif_emp"))}</td><td style={{ ...r, fontWeight: 700 }}>{fmtMoney(sum("other_deductions"))}</td><td style={{ ...r, fontWeight: 700 }}>{fmtMoney(sum("net"))}</td></tr>
        </tbody>
      </table>
      <div style={{ fontSize: 11, marginTop: 12 }}>Employer UIF: {fmtMoney(sum("uif_er"))}{sum("sdl") > 0 ? ` · SDL: ${fmtMoney(sum("sdl"))}` : ""}</div>
    </div>
  );
}

// ---------------- Timesheets ----------------
function Timesheets({ employees, sheets, holidays, projects, settings, canEdit, reload, setMsg, onPrint }) {
  const sd = settings?.period_start_day;
  const now = new Date();
  const [period, setPeriod] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  const active = employees.filter(e => e.status === "Active" || sheets.some(x => x.employee_id === e.id));
  const [empId, setEmpId] = useState(active[0]?.id || "");
  const emp = employees.find(e => e.id === empId);
  const [vals, setVals] = useState({});
  const [ots, setOts] = useState({});
  const [prj, setPrj] = useState({});
  const [notes, setNotes] = useState({});
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    const v = {}, o = {}, p = {}, nt = {};
    sheets.filter(x => x.employee_id === empId && inPeriod(x.work_date, period, sd)).forEach(x => { v[x.work_date] = String(x.qty); o[x.work_date] = n(x.ot_qty) ? String(x.ot_qty) : ""; p[x.work_date] = x.project_id || ""; nt[x.work_date] = x.note || ""; });
    setVals(v); setOts(o); setPrj(p); setNotes(nt); setDirty(false);
  }, [empId, period, sheets]);
  const unit = emp?.pay_type === "daily" ? "Days" : "Hours";
  const days = periodDates(period, sd); // full ISO dates
  const curRows = () => days.filter(k => n(vals[k]) > 0 || n(ots[k]) > 0).map(k => ({ work_date: k, qty: vals[k], ot_qty: ots[k] }));
  const sp = emp ? splitTimesheet(emp, curRows(), holidays) : null;
  const amount = emp && emp.pay_type !== "monthly" ? round2(sp.normalUnits * n(emp.rate)) : null;
  async function save() {
    const rows = [], del = [];
    days.forEach(d => {
      const k = d, q = n(vals[k]), o = n(ots[k]);
      if ((q > 0 || o > 0 || notes[k]) && (vals[k] !== undefined || ots[k] !== undefined || notes[k])) rows.push({ employee_id: empId, work_date: k, qty: q, ot_qty: o, project_id: prj[k] || null, note: notes[k] || "" });
      else del.push(k);
    });
    if (rows.length) { const r = await supabase.from("timesheets").upsert(rows, { onConflict: "employee_id,work_date" }); if (r.error) { setMsg("Save failed: " + r.error.message + " — has the Phase 10 SQL been run?"); return; } }
    for (const k of del) await supabase.from("timesheets").delete().eq("employee_id", empId).eq("work_date", k);
    setMsg("Timesheet saved."); setDirty(false); reload();
  }
  const set = (k, v) => { setVals(x => ({ ...x, [k]: v })); setDirty(true); };
  const setOt = (k, v) => { setOts(x => ({ ...x, [k]: v })); setDirty(true); };
  const setP = (k, v) => { setPrj(x => ({ ...x, [k]: v })); setDirty(true); };
  const setNote = (k, v) => { setNotes(x => ({ ...x, [k]: v })); setDirty(true); };
  const fillWeekdays = () => { const v = { ...vals }; days.forEach(d => { const k = d; if (dayKind(k, holidays) === "weekday" && (v[k] === undefined || v[k] === "")) v[k] = emp?.pay_type === "daily" ? "1" : "8"; }); setVals(v); setDirty(true); };
  const printIt = () => onPrint({ type: "timesheet", payload: { period: periodLabel(period) + (cleanStartDay(sd) > 1 ? " (" + periodText(period, sd) + ")" : ""), employee: emp, unit, rows: days.filter(d => n(vals[d]) > 0 || n(ots[d]) > 0 || notes[d]).map(d => { const k = d; return { date: k, dow: DOW[new Date(`${k}T12:00:00`).getDay()], qty: n(vals[k]), ot: n(ots[k]), tag: KIND_TAG[dayKind(k, holidays)], note: notes[k] || "" }; }), total: sp.normalUnits, amount, overtime: sp } });
  const overview = employees.filter(e => e.status === "Active").map(e => { const s2 = splitTimesheet(e, monthRows(sheets, e.id, period, sd), holidays); return { e, s2, has: monthRows(sheets, e.id, period, sd).length > 0 }; });
  return (
    <>
      <Card>
        <SectionTitle sub="Enter only the hours worked each day. Saturdays are paid at 1.5×, Sundays and public holidays at 2× automatically. On weekdays type any overtime hours in the Overtime column (1.5×). Then use “Fill hours + overtime from timesheets” inside the payroll." right={null}>Timesheet</SectionTitle>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
          <select style={{ ...inputStyle, width: 260 }} value={empId} onChange={e => setEmpId(e.target.value)}>
            <option value="">Select employee…</option>{active.map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </select>
          <input type="month" style={{ ...inputStyle, width: 170 }} value={period} onChange={e => setPeriod(e.target.value)} />
          <span style={{ fontSize: 12, color: COLORS.textMute }}>Period: {periodText(period, sd)}</span>{emp && <span style={{ fontSize: 12, color: COLORS.textMute }}>{PAY_TYPES[emp.pay_type]} · {fmtMoney(emp.rate)} · normal hourly rate {fmtMoney(sp.rate)}</span>}
        </div>
        {!emp ? <div style={{ color: COLORS.textMute, fontSize: 13 }}>Choose an employee to fill in the timesheet.</div> : (
          <>
            <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginBottom: 12 }}>
              <StatBlock label={`Normal ${unit.toLowerCase()}`} value={String(sp.normalUnits)} />
              <StatBlock label="Overtime 1.5× (hours)" value={String(round2(sp.h15))} />
              <StatBlock label="Overtime 2× (hours)" value={String(round2(sp.h2))} />
              <StatBlock label="Overtime amount" value={fmtMoney(sp.amount)} color={COLORS.green} />
              {amount !== null && <StatBlock label={`Normal pay at ${fmtMoney(emp.rate)}`} value={fmtMoney(amount)} />}
            </div>
            {emp.pay_type === "monthly" && <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 8 }}>Monthly salary: normal weekday hours are for record only. Overtime, Saturday, Sunday and public-holiday hours are paid on top of the salary.</div>}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              {canEdit && <Button onClick={save}>{dirty ? "Save timesheet" : "Saved"}</Button>}
              {canEdit && <Button variant="secondary" onClick={fillWeekdays}>Fill empty weekdays ({emp.pay_type === "daily" ? "1 day" : "8 h"})</Button>}
              <Button variant="secondary" onClick={printIt}>Print timesheet</Button>
            </div>
            <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><Th>Date</Th><Th>Day</Th><Th right>{unit}</Th><Th right>Overtime hours</Th><Th>Project</Th><Th>Note</Th></tr></thead>
              <tbody>{days.map(d => { const k = d; const dow = new Date(`${k}T12:00:00`).getDay(); const kind = dayKind(k, holidays); const we = kind !== "weekday";
                return (<tr key={k} style={{ background: we ? COLORS.paperDark : "transparent" }}>
                  <Td><span className="ledger-mono">{k}</span></Td><Td>{DOW[dow]}{we && <div style={{ fontSize: 10, color: COLORS.brass, fontWeight: 600 }}>{KIND_TAG[kind]}</div>}</Td>
                  <Td right><input data-testid="ts-qty" disabled={!canEdit} inputMode="decimal" style={{ ...inputStyle, width: 80, textAlign: "right", padding: "4px 6px" }} value={vals[k] ?? ""} onChange={e => set(k, e.target.value)} /></Td>
                  <Td right>{kind === "weekday" ? <input data-testid="ts-ot" disabled={!canEdit} inputMode="decimal" style={{ ...inputStyle, width: 80, textAlign: "right", padding: "4px 6px" }} value={ots[k] ?? ""} onChange={e => setOt(k, e.target.value)} /> : <small style={{ color: COLORS.textMute }}>all hours at premium</small>}</Td>
                  <Td><select disabled={!canEdit} style={{ ...inputStyle, padding: "4px 6px", width: 170 }} value={prj[k] || ""} onChange={e => setP(k, e.target.value)}><option value="">—</option>{projects.map(p => <option key={p.id} value={p.id}>{p.code ? p.code + " – " : ""}{p.name}</option>)}</select></Td>
                  <Td><input disabled={!canEdit} style={{ ...inputStyle, padding: "4px 8px" }} placeholder="e.g. site, sick" value={notes[k] ?? ""} onChange={e => setNote(k, e.target.value)} /></Td></tr>); })}</tbody>
            </table></div>
          </>
        )}
      </Card>
      <Card>
        <SectionTitle sub={`All active employees – ${periodLabel(period)} (${periodText(period, sd)})`}>Period overview</SectionTitle>
        <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><Th>Employee</Th><Th>Pay type</Th><Th right>Normal</Th><Th right>OT 1.5×</Th><Th right>OT 2×</Th><Th right>Overtime pay</Th></tr></thead>
          <tbody>{overview.map(({ e, s2, has }) => <tr key={e.id}><Td><a href="#o" onClick={ev => { ev.preventDefault(); setEmpId(e.id); }} style={{ color: COLORS.brass, fontWeight: 600 }}>{e.full_name}</a></Td><Td>{PAY_TYPES[e.pay_type]}</Td><Td right>{has ? `${s2.normalUnits} ${e.pay_type === "daily" ? "days" : "h"}` : "—"}</Td><Td right>{has ? round2(s2.h15) : "—"}</Td><Td right>{has ? round2(s2.h2) : "—"}</Td><Td right>{has && s2.amount ? fmtMoney(s2.amount) : "—"}</Td></tr>)}
            {!overview.length && <tr><Td><span style={{ color: COLORS.textMute }}>No active employees.</span></Td></tr>}</tbody></table>
      </Card>
    </>
  );
}

export function TimesheetDoc({ period, employee, unit, rows, total, amount, overtime }) {
  const c = { padding: "4px 6px", borderBottom: `1px solid ${COLORS.line}`, fontSize: 11 };
  return (
    <div>
      <div className="ledger-serif" style={{ fontSize: 22, fontWeight: 700 }}>Timesheet</div>
      <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 12 }}>{period}</div>
      <div style={{ fontSize: 14, fontWeight: 600 }}>{employee?.full_name}</div>
      <div style={{ fontSize: 11, color: COLORS.textMute, marginBottom: 12 }}>{employee?.job_title || ""} {employee ? `· ${PAY_TYPES[employee.pay_type]} ${fmtMoney(employee.rate)}` : ""}</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>{["Date", "Day", unit, "Overtime h", "Note"].map((h, i) => <th key={h} style={{ ...c, textAlign: i === 2 || i === 3 ? "right" : "left", color: COLORS.textMute }}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={r.date}><td style={c}>{r.date}</td><td style={c}>{r.dow}</td><td style={{ ...c, textAlign: "right" }}>{r.qty || ""}</td><td style={{ ...c, textAlign: "right" }}>{r.ot || ""}</td><td style={c}>{[r.tag, r.note].filter(Boolean).join(" · ")}</td></tr>)}
          <tr><td style={{ ...c, fontWeight: 700 }} colSpan={2}>TOTAL</td><td style={{ ...c, fontWeight: 700, textAlign: "right" }}>{Math.round(total * 100) / 100}</td><td style={{ ...c, fontWeight: 700, textAlign: "right" }}>{overtime ? Math.round(overtime.hours * 100) / 100 : ""}</td><td style={{ ...c, fontWeight: 700 }}>{amount !== null ? `Amount: ${fmtMoney(amount)}` : ""}</td></tr></tbody>
      </table>
      {overtime && overtime.lines.length > 0 && <div style={{ marginTop: 12, fontSize: 11 }}>{overtime.lines.map(l => <div key={l.label}>{l.label}: {l.hours} h × {fmtMoney(l.rate)} = <b>{fmtMoney(l.amount)}</b></div>)}</div>}
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 40, fontSize: 11 }}><div style={{ borderTop: `1px solid ${COLORS.ink}`, width: 220, paddingTop: 4 }}>Employee signature</div><div style={{ borderTop: `1px solid ${COLORS.ink}`, width: 220, paddingTop: 4 }}>Supervisor signature</div></div>
    </div>
  );
}
