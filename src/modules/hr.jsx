import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { FilterBar, EMPTY_FILTER, applyFilter, COLORS, Card, SectionTitle, StatBlock, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, todayISO, toNum, downloadCSV } from "../ui.jsx";
import { calcPayslip, DEFAULT_SETTINGS, DEFAULT_PAYE, round2 } from "./payrollCalc.js";

const CATEGORIES = { "Permanent Employee": "Permanent Employee", "Temporary/project-based Employee": "Temporary/project-based Employee", "Casual Employee": "Casual Employee" };
const PAY_TYPES = { monthly: "Monthly salary", daily: "Daily rate", hourly: "Hourly rate" };
const UNIT_LABEL = { monthly: "Months", daily: "Days worked", hourly: "Hours worked" };
const PAYE_MODES = { none: "No PAYE (below tax threshold)", auto: "Calculate PAYE automatically", manual: "Fixed PAYE amount" };
const AGE_GROUPS = { under65: "Under 65", over65: "65 and older", over75: "75 and older" };
const LEAVE_KINDS = ["Annual", "Sick", "Family responsibility", "Maternity / parental", "Unpaid", "Other"];
const n = toNum;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const periodLabel = p => { const [y, m] = String(p).split("-"); return `${MONTHS[(Number(m) || 1) - 1]} ${y}`; };

const tsTotal = (sheets, empId, period) => (sheets || []).filter(x => x.employee_id === empId && String(x.work_date).slice(0, 7) === period).reduce((s, x) => s + n(x.qty), 0);
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const daysIn = period => { const [y, m] = period.split("-").map(Number); return new Date(y, m, 0).getDate(); };
const iso = (period, d) => `${period}-${String(d).padStart(2, "0")}`;

export default function HRModule({ canEdit, addTransaction, onPrint }) {
  const [view, setView] = useState("employees");
  const [employees, setEmployees] = useState([]);
  const [leave, setLeave] = useState([]);
  const [runs, setRuns] = useState([]);
  const [settings, setSettings] = useState(null);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [openRun, setOpenRun] = useState(null);
  const [sheets, setSheets] = useState([]);

  async function load() {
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
  const tabs = [["employees", "Employees"], ["leave", "Leave"], ["timesheet", "Timesheets"], ["payroll", "Payroll"], ["settings", "Payroll settings"]];

  if (loading) return <Card>Loading HR…</Card>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {tabs.map(([k, l]) => <button key={k} onClick={() => { setView(k); setOpenRun(null); }} className="ledger-btn" style={{ border: `1px solid ${view === k ? COLORS.brass : COLORS.line}`, background: view === k ? COLORS.brass : COLORS.field, color: view === k ? COLORS.onAccent : COLORS.ink, borderRadius: 999, padding: "7px 18px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>{l}</button>)}
      </div>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 10, padding: "8px 12px", fontSize: 13, display: "flex", justifyContent: "space-between" }}><span>{msg}</span><button onClick={() => setMsg(null)} style={{ border: 0, background: "none", cursor: "pointer" }}>✕</button></div>}
      {view === "employees" && <Employees employees={employees} canEdit={canEdit} reload={load} setMsg={setMsg} />}
      {view === "leave" && <Leave employees={employees} leave={leave} canEdit={canEdit} reload={load} setMsg={setMsg} />}
      {view === "timesheet" && <Timesheets employees={employees} sheets={sheets} canEdit={canEdit} reload={load} setMsg={setMsg} onPrint={onPrint} />}
      {view === "payroll" && (openRun
        ? <RunDetail run={runs.find(r => r.id === openRun)} sheets={sheets} employees={employees} settings={eff} canEdit={canEdit} onBack={() => { setOpenRun(null); load(); }} addTransaction={addTransaction} onPrint={onPrint} setMsg={setMsg} reload={load} />
        : <RunList runs={runs} sheets={sheets} employees={employees} settings={eff} canEdit={canEdit} onOpen={setOpenRun} reload={load} setMsg={setMsg} />)}
      {view === "settings" && <PayrollSettings settings={eff} existing={settings} canEdit={canEdit} reload={load} setMsg={setMsg} />}
    </div>
  );
}

// ---------------- Employees ----------------
function Employees({ employees, canEdit, reload, setMsg }) {
  const [e, setE] = useState(null);
  async function save() {
    const row = { full_name: (e.full_name || "").trim(), code: e.code || "", job_title: e.job_title || "", department: e.department || "", start_date: e.start_date || null, end_date: e.end_date || null, status: e.status, category: e.category || "Permanent Employee", pay_type: e.pay_type, rate: n(e.rate), paye_mode: e.paye_mode, paye_fixed: n(e.paye_fixed), age_group: e.age_group, uif_applies: !!e.uif_applies, phone: e.phone || "", email: e.email || "", bank_details: e.bank_details || "", tax_number: e.tax_number || "", notes: e.notes || "" };
    if (!row.full_name) { setMsg("Enter the employee's name."); return; }
    const { error } = e.id ? await supabase.from("employees").update(row).eq("id", e.id) : await supabase.from("employees").insert(row);
    if (error) { setMsg("Save failed: " + error.message); return; }
    setE(null); setMsg("Employee saved."); reload();
  }
  async function remove(x) {
    if (!window.confirm(`Delete ${x.full_name}? Their payslips and leave records are deleted too. (Setting them to Inactive is usually better.)`)) return;
    const { error } = await supabase.from("employees").delete().eq("id", x.id);
    if (error) setMsg("Delete failed: " + error.message); else reload();
  }
  const F = ({ label, f, type, w = 180 }) => <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label><input type={type || "text"} style={inputStyle} value={e[f] ?? ""} onChange={ev => setE({ ...e, [f]: ev.target.value })} /></div>;
  const S = ({ label, f, opts, w = 180 }) => <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label><select style={inputStyle} value={e[f]} onChange={ev => setE({ ...e, [f]: ev.target.value })}>{Object.entries(opts).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>;
  const active = employees.filter(x => x.status === "Active");
  return (
    <>
      <Card>
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
          <StatBlock label="Active employees" value={String(active.length)} />
          <StatBlock label="Monthly salary bill (monthly-paid)" value={fmtMoney(active.filter(x => x.pay_type === "monthly").reduce((s, x) => s + n(x.rate), 0))} />
        </div>
      </Card>
      {e && (
        <Card>
          <SectionTitle>{e.id ? "Edit employee" : "New employee"}</SectionTitle>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <F label="Full name" f="full_name" w={240} /><F label="Employee no." f="code" w={110} /><F label="Job title" f="job_title" /><F label="Department" f="department" />
            <F label="Start date" f="start_date" type="date" w={150} /><F label="End date" f="end_date" type="date" w={150} />
            <S label="Employee category" f="category" opts={CATEGORIES} w={250} /><S label="Status" f="status" opts={{ Active: "Active", Inactive: "Inactive" }} w={130} />
            <S label="Paid by" f="pay_type" opts={PAY_TYPES} /><F label={e.pay_type === "monthly" ? "Monthly salary (R)" : e.pay_type === "daily" ? "Daily rate (R)" : "Hourly rate (R)"} f="rate" w={150} />
            <S label="PAYE tax" f="paye_mode" opts={PAYE_MODES} w={260} />
            {e.paye_mode === "manual" && <F label="Fixed PAYE per month (R)" f="paye_fixed" w={150} />}
            {e.paye_mode === "auto" && <S label="Age group (rebate)" f="age_group" opts={AGE_GROUPS} w={150} />}
            <div style={{ flex: "1 1 140px", alignSelf: "flex-end" }}><label style={{ fontSize: 13, display: "flex", gap: 6 }}><input type="checkbox" checked={!!e.uif_applies} onChange={ev => setE({ ...e, uif_applies: ev.target.checked })} />UIF applies</label></div>
            <F label="Phone" f="phone" /><F label="Email" f="email" /><F label="Tax number" f="tax_number" /><F label="Bank details" f="bank_details" w={260} /><F label="Notes" f="notes" w={260} />
          </div>
          <div style={{ height: 12 }} /><div style={{ display: "flex", gap: 8 }}><Button onClick={save}>Save employee</Button><Button variant="secondary" onClick={() => setE(null)}>Cancel</Button></div>
        </Card>
      )}
      <Card>
        <SectionTitle right={canEdit && <Button onClick={() => setE({ full_name: "", code: "", job_title: "", department: "", start_date: todayISO(), end_date: "", status: "Active", category: "Permanent Employee", pay_type: "monthly", rate: "", paye_mode: "none", paye_fixed: "", age_group: "under65", uif_applies: true, phone: "", email: "", bank_details: "", tax_number: "", notes: "" })}>+ New employee</Button>}>Employees</SectionTitle>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><Th>Name</Th><Th>Job title</Th><Th>Category</Th><Th>Paid</Th><Th right>Rate</Th><Th>PAYE</Th><Th>Status</Th><Th></Th></tr></thead>
            <tbody>
              {employees.map(x => (
                <tr key={x.id}><Td><b>{x.full_name}</b><br /><small style={{ color: COLORS.textMute }}>{x.code} {x.department}</small></Td><Td>{x.job_title}</Td><Td><small>{x.category || "Permanent Employee"}</small></Td><Td>{PAY_TYPES[x.pay_type]}</Td><Td right>{fmtMoney(x.rate)}</Td><Td><small>{x.paye_mode === "auto" ? "Auto" : x.paye_mode === "manual" ? fmtMoney(x.paye_fixed) : "None"}</small></Td>
                  <Td><Badge color={x.status === "Active" ? COLORS.green : COLORS.textMute}>{x.status}</Badge></Td>
                  <Td style={{ whiteSpace: "nowrap" }}>{canEdit && <><Button variant="secondary" style={{ padding: "3px 12px", marginRight: 6 }} onClick={() => setE({ ...x, start_date: x.start_date || "", end_date: x.end_date || "" })}>Edit</Button><Button variant="danger" style={{ padding: "3px 12px" }} onClick={() => remove(x)}>✕</Button></>}</Td></tr>
              ))}
              {!employees.length && <tr><Td><span style={{ color: COLORS.textMute }}>No employees yet.</span></Td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

// ---------------- Leave ----------------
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
function RunList({ runs, sheets, employees, settings, canEdit, onOpen, reload, setMsg }) {
  const now = new Date();
  const [period, setPeriod] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  async function create() {
    if (runs.some(r => r.period === period)) { setMsg(`A payroll for ${periodLabel(period)} already exists. Open it from the list.`); return; }
    const active = employees.filter(e => e.status === "Active");
    if (!active.length) { setMsg("Add at least one active employee first."); return; }
    const { data: run, error } = await supabase.from("payroll_runs").insert({ period, status: "draft" }).select().single();
    if (error) { setMsg("Could not create payroll: " + error.message); return; }
    const rows = active.map(e => {
      const ts = tsTotal(sheets, e.id, period);
      const c = calcPayslip(e, e.pay_type !== "monthly" && ts > 0 ? { units: ts } : {}, settings);
      return { run_id: run.id, employee_id: e.id, employee_name: e.full_name, pay_type: e.pay_type, rate: e.rate, units: c.units, basic: c.basic, overtime: 0, bonus: 0, allowances: 0, gross: c.gross, paye: c.paye, uif_emp: c.uif_emp, uif_er: c.uif_er, sdl: c.sdl, other_deductions: 0, net: c.net };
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

function RunDetail({ run, sheets, employees, settings, canEdit, onBack, addTransaction, onPrint, setMsg, reload }) {
  const [lines, setLines] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [empQ, setEmpQ] = useState("");
  const locked = run.status === "final" || !canEdit;
  async function loadLines() { const { data } = await supabase.from("payslips").select("*").eq("run_id", run.id).order("employee_name"); setLines(data || []); setDirty(false); }
  useEffect(() => { loadLines(); }, [run.id]);

  const recalc = l => {
    const emp = employees.find(e => e.id === l.employee_id) || { pay_type: l.pay_type, rate: l.rate, paye_mode: "none", uif_applies: true };
    const live = { ...emp, rate: l.rate, pay_type: l.pay_type };
    const c = calcPayslip(live, { units: l.units, overtime: l.overtime, bonus: l.bonus, allowances: l.allowances, other_deductions: l.other_deductions }, settings);
    return { ...l, units: l.units, basic: c.basic, gross: c.gross, paye: c.paye, uif_emp: c.uif_emp, uif_er: c.uif_er, sdl: c.sdl, net: c.net };
  };
  const edit = (id, f, v) => { setLines(ls => ls.map(l => (l.id === id ? recalc({ ...l, [f]: v }) : l))); setDirty(true); };
  async function save() {
    const results = await Promise.all(lines.map(l => supabase.from("payslips").update({ units: n(l.units), basic: l.basic, overtime: n(l.overtime), bonus: n(l.bonus), allowances: n(l.allowances), gross: l.gross, paye: l.paye, uif_emp: l.uif_emp, uif_er: l.uif_er, sdl: l.sdl, other_deductions: n(l.other_deductions), net: l.net }).eq("id", l.id)));
    const bad = results.find(r => r.error);
    if (bad) setMsg("Save failed: " + bad.error.message); else { setDirty(false); setMsg("Payroll saved."); }
  }
  function fillFromTimesheets() {
    let cnt = 0;
    setLines(ls => ls.map(l => {
      const e = employees.find(x => x.id === l.employee_id);
      if (!e || l.pay_type === "monthly") return l;
      const t = tsTotal(sheets, l.employee_id, run.period);
      if (!t) return l;
      cnt++; return recalc({ ...l, units: t });
    }));
    setDirty(true); setMsg(cnt ? `Days/hours filled in from the timesheets for ${cnt} employee(s). Check, then Save.` : "No timesheet entries found for this month.");
  }
  async function finalise() {
    if (dirty) await save();
    if (!window.confirm("Finalise this payroll? It will be locked.")) return;
    await supabase.from("payroll_runs").update({ status: "final" }).eq("id", run.id); await reload(); onBack();
  }
  async function reopen() { await supabase.from("payroll_runs").update({ status: "draft" }).eq("id", run.id); await reload(); onBack(); }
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
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!locked && <Button onClick={save}>{dirty ? "Save changes" : "Saved"}</Button>}
          {!locked && <Button variant="secondary" onClick={finalise}>Finalise payroll</Button>}
          {run.status === "final" && canEdit && <Button variant="secondary" onClick={reopen}>Re-open</Button>}
          {!locked && <Button variant="secondary" onClick={fillFromTimesheets}>Fill days/hours from timesheets</Button>}
          <Button variant="secondary" onClick={() => onPrint({ type: "payrollSummary", payload: doc })}>Print summary</Button>
          <Button variant="secondary" onClick={exportCsv}>Export CSV</Button>
          {canEdit && <Button variant="secondary" onClick={postToTransactions}>Record net pay in Transactions</Button>}
        </div>
      </Card>
      <Card>
        <div style={{ margin: "0 0 12px" }}><input type="search" placeholder="Find an employee…" value={empQ} onChange={e => setEmpQ(e.target.value)} style={{ ...inputStyle, width: 240 }} /></div>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><Th>Employee</Th><Th right>Days/hrs/months</Th><Th right>Basic</Th><Th right>Overtime</Th><Th right>Bonus</Th><Th right>Allowances</Th><Th right>Other deductions</Th><Th right>Gross</Th><Th right>PAYE</Th><Th right>UIF</Th><Th right>Net pay</Th><Th></Th></tr></thead>
          <tbody>
            {lines.filter(l => l.employee_name.toLowerCase().includes(empQ.trim().toLowerCase())).map(l => (
              <tr key={l.id}><Td><b>{l.employee_name}</b><br /><small style={{ color: COLORS.textMute }}>{PAY_TYPES[l.pay_type]} · {fmtMoney(l.rate)}</small></Td>
                <Td right>{inp(l, "units", 60)}<br /><small style={{ color: COLORS.textMute }}>{UNIT_LABEL[l.pay_type]}</small></Td>
                <Td right>{fmtMoney(l.basic)}</Td><Td right>{inp(l, "overtime")}</Td><Td right>{inp(l, "bonus")}</Td><Td right>{inp(l, "allowances")}</Td><Td right>{inp(l, "other_deductions")}</Td>
                <Td right>{fmtMoney(l.gross)}</Td><Td right>{fmtMoney(l.paye)}</Td><Td right>{fmtMoney(l.uif_emp)}</Td><Td right><b>{fmtMoney(l.net)}</b></Td>
                <Td><Button variant="secondary" style={{ padding: "3px 12px" }} onClick={() => onPrint({ type: "payslip", payload: { period: periodLabel(run.period), line: l, employee: employees.find(e => e.id === l.employee_id) } })}>Payslip</Button></Td></tr>
            ))}
          </tbody>
        </table></div>
        <div style={{ fontSize: 12, color: COLORS.textMute, marginTop: 10 }}>Automatic PAYE treats each month's gross pay as if it repeats for 12 months and applies the rebate for the age group. Bonuses and irregular payments may need to be checked with your accountant.</div>
      </Card>
    </>
  );
}

// ---------------- Payroll settings ----------------
function PayrollSettings({ settings, existing, canEdit, reload, setMsg }) {
  const [s, setS] = useState({ ...settings, payeText: JSON.stringify(settings.paye, null, 2) });
  async function save() {
    let paye;
    try { paye = JSON.parse(s.payeText); if (!Array.isArray(paye.brackets) || !paye.rebates) throw new Error("bad"); } catch (e) { setMsg("The tax table text is not valid. Reset it or fix it."); return; }
    const row = { uif_emp_pct: n(s.uif_emp_pct), uif_er_pct: n(s.uif_er_pct), uif_cap: n(s.uif_cap), sdl_pct: n(s.sdl_pct), paye };
    const { error } = existing?.id ? await supabase.from("payroll_settings").update(row).eq("id", existing.id) : await supabase.from("payroll_settings").insert(row);
    if (error) setMsg("Save failed: " + error.message); else { setMsg("Payroll settings saved."); reload(); }
  }
  const F = ({ label, f }) => <div style={{ flex: "1 1 170px" }}><Label>{label}</Label><input disabled={!canEdit} style={inputStyle} value={s[f] ?? ""} onChange={e => setS({ ...s, [f]: e.target.value })} /></div>;
  return (
    <Card>
      <SectionTitle sub="Tax rules change every March. The defaults below are the SARS 2026/27 figures — update them each tax year.">Payroll settings</SectionTitle>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <F label="UIF employee %" f="uif_emp_pct" /><F label="UIF employer %" f="uif_er_pct" /><F label="UIF monthly earnings ceiling (R)" f="uif_cap" /><F label="SDL % (0 if payroll under R500 000 a year)" f="sdl_pct" />
      </div>
      <div style={{ height: 12 }} /><Label>PAYE tax table (brackets and rebates, annual)</Label>
      <textarea disabled={!canEdit} style={{ ...inputStyle, minHeight: 260, fontFamily: "'IBM Plex Mono', monospace", fontSize: 12 }} value={s.payeText} onChange={e => setS({ ...s, payeText: e.target.value })} />
      <div style={{ height: 12 }} /><div style={{ display: "flex", gap: 8 }}>{canEdit && <Button onClick={save}>Save settings</Button>}{canEdit && <Button variant="secondary" onClick={() => setS({ ...s, payeText: JSON.stringify(DEFAULT_PAYE, null, 2) })}>Reset tax table to 2026/27</Button>}</div>
    </Card>
  );
}

// ---------------- Printable documents ----------------
export function PayslipDoc({ period, line, employee }) {
  const row = (label, v, bold) => <div style={{ display: "flex", justifyContent: "space-between", padding: "5px 0", borderBottom: `1px solid ${COLORS.line}`, fontWeight: bold ? 700 : 400, fontSize: 12 }}><span>{label}</span><span className="ledger-mono">{fmtMoney(v)}</span></div>;
  return (
    <div>
      <div className="ledger-serif" style={{ fontSize: 22, fontWeight: 700 }}>Payslip</div>
      <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 16 }}>{period}</div>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 18, fontSize: 12 }}>
        <div><div style={{ fontSize: 10, color: COLORS.textMute, textTransform: "uppercase" }}>Employee</div><div style={{ fontSize: 15, fontWeight: 600 }}>{line.employee_name}</div>{employee?.job_title && <div>{employee.job_title}</div>}{employee?.code && <div>Employee no: {employee.code}</div>}{employee?.tax_number && <div>Tax no: {employee.tax_number}</div>}</div>
        <div style={{ textAlign: "right" }}><div>{line.pay_type === "monthly" ? "Monthly salary" : line.pay_type === "daily" ? "Daily rate" : "Hourly rate"}: <span className="ledger-mono">{fmtMoney(line.rate)}</span></div>{line.pay_type !== "monthly" && <div>{line.pay_type === "daily" ? "Days" : "Hours"} worked: <span className="ledger-mono">{line.units}</span></div>}</div>
      </div>
      <div style={{ display: "flex", gap: 30 }}>
        <div style={{ flex: 1 }}>
          <div className="ledger-serif" style={{ fontWeight: 700, marginBottom: 4 }}>Earnings</div>
          {row("Basic pay", line.basic)}{n(line.overtime) > 0 && row("Overtime", line.overtime)}{n(line.bonus) > 0 && row("Bonus", line.bonus)}{n(line.allowances) > 0 && row("Allowances", line.allowances)}{row("Gross pay", line.gross, true)}
        </div>
        <div style={{ flex: 1 }}>
          <div className="ledger-serif" style={{ fontWeight: 700, marginBottom: 4 }}>Deductions</div>
          {n(line.paye) > 0 && row("PAYE", line.paye)}{n(line.uif_emp) > 0 && row("UIF (employee)", line.uif_emp)}{n(line.other_deductions) > 0 && row("Other deductions", line.other_deductions)}{row("Total deductions", n(line.paye) + n(line.uif_emp) + n(line.other_deductions), true)}
        </div>
      </div>
      <div style={{ marginTop: 18, padding: "12px 14px", background: COLORS.greenSoft, borderRadius: 8, display: "flex", justifyContent: "space-between", fontSize: 16, fontWeight: 700 }}><span>NET PAY</span><span className="ledger-mono">{fmtMoney(line.net)}</span></div>
      {(n(line.uif_er) > 0 || n(line.sdl) > 0) && <div style={{ fontSize: 10, color: COLORS.textMute, marginTop: 10 }}>Employer contributions (not deducted from pay): UIF {fmtMoney(line.uif_er)}{n(line.sdl) > 0 ? ` · SDL ${fmtMoney(line.sdl)}` : ""}</div>}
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
function Timesheets({ employees, sheets, canEdit, reload, setMsg, onPrint }) {
  const now = new Date();
  const [period, setPeriod] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  const active = employees.filter(e => e.status === "Active" || sheets.some(x => x.employee_id === e.id));
  const [empId, setEmpId] = useState(active[0]?.id || "");
  const emp = employees.find(e => e.id === empId);
  const [vals, setVals] = useState({});
  const [notes, setNotes] = useState({});
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    const v = {}, nt = {};
    sheets.filter(x => x.employee_id === empId && String(x.work_date).slice(0, 7) === period).forEach(x => { v[x.work_date] = String(x.qty); nt[x.work_date] = x.note || ""; });
    setVals(v); setNotes(nt); setDirty(false);
  }, [empId, period, sheets]);
  const unit = emp?.pay_type === "daily" ? "Days" : "Hours";
  const total = Object.values(vals).reduce((s, v) => s + n(v), 0);
  const amount = emp && emp.pay_type !== "monthly" ? round2(total * n(emp.rate)) : null;
  const days = Array.from({ length: daysIn(period) }, (_, i) => i + 1);
  async function save() {
    const rows = [], del = [];
    days.forEach(d => {
      const k = iso(period, d), q = n(vals[k]);
      if (vals[k] !== undefined && vals[k] !== "" && (q > 0 || notes[k])) rows.push({ employee_id: empId, work_date: k, qty: q, note: notes[k] || "" });
      else del.push(k);
    });
    if (rows.length) { const r = await supabase.from("timesheets").upsert(rows, { onConflict: "employee_id,work_date" }); if (r.error) { setMsg("Save failed: " + r.error.message + " — has the Phase 4 SQL been run?"); return; } }
    for (const k of del) await supabase.from("timesheets").delete().eq("employee_id", empId).eq("work_date", k);
    setMsg("Timesheet saved."); setDirty(false); reload();
  }
  const set = (k, v) => { setVals(x => ({ ...x, [k]: v })); setDirty(true); };
  const setNote = (k, v) => { setNotes(x => ({ ...x, [k]: v })); setDirty(true); };
  const fillWeekdays = () => { const v = { ...vals }; days.forEach(d => { const dow = new Date(`${iso(period, d)}T12:00:00`).getDay(); if (dow >= 1 && dow <= 5 && (v[iso(period, d)] === undefined || v[iso(period, d)] === "")) v[iso(period, d)] = emp?.pay_type === "daily" ? "1" : "8"; }); setVals(v); setDirty(true); };
  const printIt = () => onPrint({ type: "timesheet", payload: { period: periodLabel(period), employee: emp, unit, rows: days.filter(d => n(vals[iso(period, d)]) > 0 || notes[iso(period, d)]).map(d => ({ date: iso(period, d), dow: DOW[new Date(`${iso(period, d)}T12:00:00`).getDay()], qty: n(vals[iso(period, d)]), note: notes[iso(period, d)] || "" })), total, amount } });
  // overview of everyone this month
  const overview = employees.filter(e => e.status === "Active").map(e => ({ e, t: tsTotal(sheets, e.id, period) }));
  return (
    <>
      <Card>
        <SectionTitle sub="Enter the hours (or days) worked every day. Save as you go; at month end print it, then use “Fill days/hours from timesheets” inside the payroll." right={null}>Timesheet</SectionTitle>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
          <select style={{ ...inputStyle, width: 260 }} value={empId} onChange={e => setEmpId(e.target.value)}>
            <option value="">Select employee…</option>{active.map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </select>
          <input type="month" style={{ ...inputStyle, width: 170 }} value={period} onChange={e => setPeriod(e.target.value)} />
          {emp && <span style={{ fontSize: 12, color: COLORS.textMute }}>{PAY_TYPES[emp.pay_type]} · {fmtMoney(emp.rate)}</span>}
        </div>
        {!emp ? <div style={{ color: COLORS.textMute, fontSize: 13 }}>Choose an employee to fill in the timesheet.</div> : (
          <>
            <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginBottom: 12 }}>
              <StatBlock label={`${unit} this month`} value={String(Math.round(total * 100) / 100)} />
              {amount !== null && <StatBlock label={`Amount at ${fmtMoney(emp.rate)}`} value={fmtMoney(amount)} color={COLORS.green} />}
              {amount === null && <div style={{ fontSize: 12, color: COLORS.textMute, alignSelf: "center" }}>Monthly salary: hours are for record only; the payslip uses 1 month.</div>}
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              {canEdit && <Button onClick={save}>{dirty ? "Save timesheet" : "Saved"}</Button>}
              {canEdit && <Button variant="secondary" onClick={fillWeekdays}>Fill empty weekdays ({emp.pay_type === "daily" ? "1 day" : "8 h"})</Button>}
              <Button variant="secondary" onClick={printIt}>Print timesheet</Button>
            </div>
            <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><Th>Date</Th><Th>Day</Th><Th right>{unit}</Th><Th>Note</Th></tr></thead>
              <tbody>{days.map(d => { const k = iso(period, d); const dow = new Date(`${k}T12:00:00`).getDay(); const we = dow === 0 || dow === 6;
                return (<tr key={k} style={{ background: we ? COLORS.paperDark : "transparent" }}>
                  <Td><span className="ledger-mono">{k}</span></Td><Td>{DOW[dow]}</Td>
                  <Td right><input disabled={!canEdit} inputMode="decimal" style={{ ...inputStyle, width: 80, textAlign: "right", padding: "4px 6px" }} value={vals[k] ?? ""} onChange={e => set(k, e.target.value)} /></Td>
                  <Td><input disabled={!canEdit} style={{ ...inputStyle, padding: "4px 8px" }} placeholder="e.g. site, overtime, sick" value={notes[k] ?? ""} onChange={e => setNote(k, e.target.value)} /></Td></tr>); })}</tbody>
            </table></div>
          </>
        )}
      </Card>
      <Card>
        <SectionTitle sub={`All active employees – ${periodLabel(period)}`}>Month overview</SectionTitle>
        <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><Th>Employee</Th><Th>Pay type</Th><Th right>Total</Th><Th right>Amount</Th></tr></thead>
          <tbody>{overview.map(({ e, t }) => <tr key={e.id}><Td><a href="#o" onClick={ev => { ev.preventDefault(); setEmpId(e.id); }} style={{ color: COLORS.brass, fontWeight: 600 }}>{e.full_name}</a></Td><Td>{PAY_TYPES[e.pay_type]}</Td><Td right>{t ? `${Math.round(t * 100) / 100} ${e.pay_type === "daily" ? "days" : "h"}` : "—"}</Td><Td right>{e.pay_type !== "monthly" && t ? fmtMoney(round2(t * n(e.rate))) : "—"}</Td></tr>)}
            {!overview.length && <tr><Td><span style={{ color: COLORS.textMute }}>No active employees.</span></Td></tr>}</tbody></table>
      </Card>
    </>
  );
}

export function TimesheetDoc({ period, employee, unit, rows, total, amount }) {
  const c = { padding: "4px 6px", borderBottom: `1px solid ${COLORS.line}`, fontSize: 11 };
  return (
    <div>
      <div className="ledger-serif" style={{ fontSize: 22, fontWeight: 700 }}>Timesheet</div>
      <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 12 }}>{period}</div>
      <div style={{ fontSize: 14, fontWeight: 600 }}>{employee?.full_name}</div>
      <div style={{ fontSize: 11, color: COLORS.textMute, marginBottom: 12 }}>{employee?.job_title || ""} {employee ? `· ${PAY_TYPES[employee.pay_type]} ${fmtMoney(employee.rate)}` : ""}</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>{["Date", "Day", unit, "Note"].map((h, i) => <th key={h} style={{ ...c, textAlign: i === 2 ? "right" : "left", color: COLORS.textMute }}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={r.date}><td style={c}>{r.date}</td><td style={c}>{r.dow}</td><td style={{ ...c, textAlign: "right" }}>{r.qty || ""}</td><td style={c}>{r.note}</td></tr>)}
          <tr><td style={{ ...c, fontWeight: 700 }} colSpan={2}>TOTAL</td><td style={{ ...c, fontWeight: 700, textAlign: "right" }}>{Math.round(total * 100) / 100}</td><td style={{ ...c, fontWeight: 700 }}>{amount !== null ? `Amount: ${fmtMoney(amount)}` : ""}</td></tr></tbody>
      </table>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 40, fontSize: 11 }}><div style={{ borderTop: `1px solid ${COLORS.ink}`, width: 220, paddingTop: 4 }}>Employee signature</div><div style={{ borderTop: `1px solid ${COLORS.ink}`, width: 220, paddingTop: 4 }}>Supervisor signature</div></div>
    </div>
  );
}
