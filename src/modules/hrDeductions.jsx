import React, { useState, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { COLORS, Card, SectionTitle, StatBlock, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, toNum, downloadCSV, stable} from "../ui.jsx";

const n = toNum;
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
export const DED_KINDS = { loan: "Employee loan (repayment)", advance: "Salary advance", equipment: "Company equipment", damage: "Damage recovery", union: "Union fees", other: "Other deduction" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pLabel = p => { const [y, m] = String(p).split("-"); return `${MONTHS[(Number(m) || 1) - 1]} ${y}`; };
const isLimited = k => ["loan", "advance", "equipment", "damage"].includes(k);

export const paidSoFar = (hist, id) => hist.filter(h => h.deduction_id === id).reduce((s, h) => s + n(h.amount), 0);
export const balanceOf = (d, hist) => (n(d.total_owed) ? r2(n(d.total_owed) - paidSoFar(hist, d.id)) : null);

// Items that must be deducted in a payroll month for one employee (used when a payroll is created)
export function dueDeductions(deds, hist, empId, period) {
  return (deds || []).filter(d => d.employee_id === empId && d.status === "active" && d.start_period <= period && (!d.end_period || d.end_period >= period) && (d.recurring || d.start_period === period))
    .map(d => {
      const bal = balanceOf(d, (hist || []).filter(h => h.period !== period));
      if (bal !== null && bal <= 0) return null;
      let amount = d.mode === "fixed" ? n(d.amount) : 0;
      if (bal !== null && d.mode === "fixed") amount = Math.min(amount, bal);
      return { id: Math.random().toString(36).slice(2), kind: "deduction", code: d.kind, label: d.label || DED_KINDS[d.kind], amount: String(amount), pct: "", mode: d.mode === "percent" ? "percent" : "fixed", rate: d.mode === "percent" ? String(d.amount) : "", ded_id: d.id };
    }).filter(Boolean);
}

export function Deductions({ employees, deds, hist, runs, canEdit, reload, setMsg, onPrint }) {
  const [f, setF] = useState(null);
  const [empF, setEmpF] = useState("");
  const [open, setOpen] = useState(null);
  const now = new Date(); const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const blank = () => ({ employee_id: employees[0]?.id || "", kind: "loan", label: "", mode: "fixed", amount: "", recurring: true, start_period: cur, end_period: "", total_owed: "", note: "" });
  const nameOf = id => employees.find(e => e.id === id)?.full_name || "—";
  async function save() {
    if (!f.employee_id || !(n(f.amount) > 0)) { setMsg("Choose the employee and enter the deduction amount."); return; }
    const row = { employee_id: f.employee_id, kind: f.kind, label: f.label || DED_KINDS[f.kind], mode: f.mode, amount: n(f.amount), recurring: !!f.recurring, start_period: f.start_period, end_period: f.end_period || null, total_owed: isLimited(f.kind) ? n(f.total_owed) : 0, note: f.note || "", status: "active" };
    const { error } = f.id ? await supabase.from("employee_deductions").update(row).eq("id", f.id) : await supabase.from("employee_deductions").insert(row);
    if (error) { setMsg("Save failed: " + error.message + " — has the Phase 10 SQL been run?"); return; }
    setF(null); setMsg("Deduction saved. It is added automatically to each new payroll from " + pLabel(row.start_period) + "."); reload();
  }
  async function setStatus(d, status) { await supabase.from("employee_deductions").update({ status }).eq("id", d.id); reload(); }
  async function del(d) { if (!window.confirm("Delete this deduction and its history?")) return; await supabase.from("employee_deductions").delete().eq("id", d.id); reload(); }
  const list = deds.filter(d => !empF || d.employee_id === empF);
  const activeList = deds.filter(d => d.status === "active");
  const totOwed = deds.reduce((s, d) => s + (balanceOf(d, hist) || 0), 0);
  const F = stable("hrDeductions.jsx:F:46", ({ k, label, w = 150, type, children }) => <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label>{children || <input type={type || "text"} style={inputStyle} value={f[k] ?? ""} onChange={e => setF({ ...f, [k]: e.target.value })} />}</div>);
  const exportCsv = () => downloadCSV("deductions.csv", [["Employee", "Type", "Description", "Mode", "Amount", "Recurring", "From", "To", "Total owed", "Recovered", "Balance", "Status"], ...deds.map(d => [nameOf(d.employee_id), DED_KINDS[d.kind], d.label, d.mode, d.amount, d.recurring ? "yes" : "once", d.start_period, d.end_period || "", d.total_owed, paidSoFar(hist, d.id), balanceOf(d, hist) ?? "", d.status])]);
  return (
    <>
      <Card>
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
          <StatBlock label="Active deductions" value={String(activeList.length)} />
          <StatBlock label="Loans / advances still to recover" value={fmtMoney(totOwed)} color={COLORS.rust} />
        </div>
        <div style={{ fontSize: 12, color: COLORS.textMute, marginTop: 10 }}>Statutory deductions (PAYE, UIF, SDL) are calculated automatically; medical aid and pension / provident fund come from each employee's record. Use this tab for loans, advances, equipment, damage recovery, union fees and any other deduction. Deductions are added to every new payroll automatically, shown on the payslip, and written to the history when the payroll is finalised.</div>
      </Card>
      {f && (
        <Card>
          <SectionTitle>{f.id ? "Edit deduction" : "New deduction"}</SectionTitle>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <F label="Employee" w={220}><select style={inputStyle} value={f.employee_id} onChange={e => setF({ ...f, employee_id: e.target.value })}>{employees.map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}</select></F>
            <F label="Type" w={220}><select data-testid="ded-kind" style={inputStyle} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>{Object.entries(DED_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
            <F k="label" label="Description (shown on payslip)" w={240} />
            <F label="Fixed amount or percentage" w={200}><select style={inputStyle} value={f.mode} onChange={e => setF({ ...f, mode: e.target.value })}><option value="fixed">Fixed amount (R)</option><option value="percent">% of gross pay</option></select></F>
            <F k="amount" label={f.mode === "percent" ? "Percentage (%)" : "Amount per payroll (R)"} w={150} />
            <F label="How often" w={190}><select style={inputStyle} value={f.recurring ? "r" : "o"} onChange={e => setF({ ...f, recurring: e.target.value === "r" })}><option value="r">Recurring every month</option><option value="o">One-time (start month only)</option></select></F>
            <F k="start_period" label="Starts in" type="month" w={160} />{f.recurring && <F k="end_period" label="Ends in (optional)" type="month" w={160} />}
            {isLimited(f.kind) && <F k="total_owed" label="Total to recover (R)" w={160} />}
            <F k="note" label="Note" w={260} />
          </div>
          {isLimited(f.kind) && <div style={{ fontSize: 12, color: COLORS.textMute, marginTop: 6 }}>A loan or advance stops by itself once the total has been recovered; the last deduction is reduced to the balance.{f.kind === "damage" && " Damage recovery may only be deducted where the law allows it and the employee has agreed in writing (BCEA s34)."}</div>}
          <div style={{ height: 12 }} /><div style={{ display: "flex", gap: 8 }}><Button onClick={save}>Save deduction</Button><Button variant="secondary" onClick={() => setF(null)}>Cancel</Button></div>
        </Card>
      )}
      <Card>
        <SectionTitle right={<div style={{ display: "flex", gap: 8 }}>{canEdit && <Button onClick={() => setF(blank())}>+ New deduction</Button>}<Button variant="secondary" onClick={exportCsv}>Export CSV</Button></div>}>Deductions and loans</SectionTitle>
        <div style={{ marginBottom: 10 }}><select style={{ ...inputStyle, width: 240 }} value={empF} onChange={e => setEmpF(e.target.value)}><option value="">All employees</option>{employees.map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}</select></div>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><Th>Employee</Th><Th>Deduction</Th><Th right>Amount</Th><Th>When</Th><Th right>Total owed</Th><Th right>Recovered</Th><Th right>Balance</Th><Th>Status</Th><Th></Th></tr></thead>
          <tbody>
            {list.map(d => { const bal = balanceOf(d, hist); const done = bal !== null && bal <= 0;
              return (<React.Fragment key={d.id}><tr>
                <Td><b>{nameOf(d.employee_id)}</b></Td><Td>{d.label}<br /><small style={{ color: COLORS.textMute }}>{DED_KINDS[d.kind]}</small></Td>
                <Td right>{d.mode === "percent" ? `${d.amount}%` : fmtMoney(d.amount)}</Td><Td><small>{d.recurring ? `Monthly from ${pLabel(d.start_period)}${d.end_period ? " to " + pLabel(d.end_period) : ""}` : `Once, ${pLabel(d.start_period)}`}</small></Td>
                <Td right>{n(d.total_owed) ? fmtMoney(d.total_owed) : "—"}</Td><Td right>{fmtMoney(paidSoFar(hist, d.id))}</Td><Td right>{bal === null ? "—" : <b style={{ color: bal > 0 ? COLORS.rust : COLORS.green }}>{fmtMoney(bal)}</b>}</Td>
                <Td><Badge color={done ? COLORS.green : d.status === "active" ? COLORS.brass : COLORS.textMute}>{done ? "Fully recovered" : d.status === "active" ? "Active" : "Stopped"}</Badge></Td>
                <Td style={{ whiteSpace: "nowrap" }}><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => setOpen(open === d.id ? null : d.id)}>History</Button>{canEdit && <><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => setF({ ...d, amount: String(d.amount), total_owed: d.total_owed ? String(d.total_owed) : "", end_period: d.end_period || "" })}>Edit</Button>{d.status === "active" ? <Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => setStatus(d, "stopped")}>Stop</Button> : <Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => setStatus(d, "active")}>Resume</Button>}<Button variant="danger" style={{ padding: "3px 10px" }} onClick={() => del(d)}>✕</Button></>}</Td></tr>
                {open === d.id && <tr><td colSpan={9} style={{ padding: "6px 14px", background: COLORS.field, fontSize: 12 }}>{hist.filter(h => h.deduction_id === d.id).length ? hist.filter(h => h.deduction_id === d.id).map(h => <span key={h.id} style={{ display: "inline-block", marginRight: 16 }}>{pLabel(h.period)}: <b>{fmtMoney(h.amount)}</b></span>) : "No payments recovered yet (history is written when a payroll is finalised)."}</td></tr>}
              </React.Fragment>); })}
            {!list.length && <tr><Td><span style={{ color: COLORS.textMute }}>No deductions yet.</span></Td></tr>}
          </tbody>
        </table></div>
      </Card>
    </>
  );
}
