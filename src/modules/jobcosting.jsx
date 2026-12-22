import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { FilterBar, EMPTY_FILTER, applyFilter, COLORS, Card, SectionTitle, StatBlock, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, todayISO, toNum, downloadCSV, stable} from "../ui.jsx";
import { calcEstimate } from "./steelCalc.js";
import { jobFigures } from "./jobs.jsx";
import { BudgetCard, VarianceTab, budgetFromEstimate, actualByCategory } from "./jobsheet.jsx";

const n = toNum;
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
export const COST_CATS = ["Labour", "Materials", "Purchases", "Consumables", "Galvanising", "Equipment", "Subcontractor", "Transport", "Other"];
const LINKS = { project: "Project", quotation: "Quotation", invoice: "Invoice", job_card: "Work order / Job card" };
const pct = v => (isFinite(v) ? v.toFixed(1) + "%" : "—");

// Pure maths for one project (also used by the dashboard project board)
export function projectFigures(p, { costs, quotes, invoices, jobs, moves, estimates, budget = [] }) {
  const est = estimates.find(e => e.id === p.estimate_id);
  const bl = budget.filter(r => r.project_id === p.id);
  const estimated = bl.length ? r2(bl.filter(r => r.category !== "Markup").reduce((s, r) => s + n(r.amount), 0)) : est ? calcEstimate({ ...est, secs: est.secs || [] }, 0).t.direct : null;
  const qs = quotes.filter(q => q.projectId === p.id && q.status !== "declined");
  const won = qs.filter(q => ["accepted", "converted"].includes(q.status));
  const quoted = (won.length ? won : qs.slice().sort((a, b) => String(b.issueDate).localeCompare(String(a.issueDate))).slice(0, 1)).reduce((s, q) => s + n(q.amount), 0);
  const invoiced = invoices.filter(i => i.projectId === p.id).reduce((s, i) => s + n(i.amount), 0);
  const entries = costs.filter(c => c.project_id === p.id);
  const byCat = {}; entries.forEach(c => { byCat[c.category] = (byCat[c.category] || 0) + n(c.amount); });
  const cards = jobs.filter(j => j.project_id === p.id).map(j => jobFigures(j, moves));
  const cardLab = cards.reduce((s, f) => s + f.lab, 0), cardMat = cards.reduce((s, f) => s + f.matCost, 0);
  if (cardLab) byCat["Labour (job cards)"] = cardLab;
  if (cardMat) byCat["Materials (job cards)"] = cardMat;
  const actual = entries.reduce((s, c) => s + n(c.amount), 0) + cardLab + cardMat;
  const revenue = invoiced > 0 ? invoiced : quoted > 0 ? quoted : n(p.budget);
  const basis = invoiced > 0 ? "invoiced value" : quoted > 0 ? "quoted value" : "budget";
  const profit = revenue - actual;
  return { estimated, quoted, invoiced, actual, byCat, entries, revenue, basis, profit, margin: revenue ? (profit / revenue) * 100 : NaN, variance: estimated == null ? null : actual - estimated };
}

export default function JobCostingModule({ projects, quotes, invoices, canEdit, onPrint, onSend, userEmail }) {
  const [view, setView] = useState("profit");
  const [costs, setCosts] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [moves, setMoves] = useState([]);
  const [estimates, setEstimates] = useState([]);
  const [budget, setBudget] = useState([]);
  const [pos, setPos] = useState([]);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null);
  const [pid, setPid] = useState(null);
  const [flt, setFlt] = useState(EMPTY_FILTER);

  async function load() {
    const a = await supabase.from("job_costs").select("*").order("cost_date", { ascending: false });
    if (a.error) { setMsg("Could not load job costing: " + a.error.message + " — has the Phase 7 SQL been run?"); setLoading(false); return; }
    setCosts(a.data || []);
    const [b, c, d] = await Promise.all([supabase.from("job_cards").select("*"), supabase.from("stock_moves").select("*"), supabase.from("steel_estimates").select("id,number,secs,galv")]);
    setJobs(b.data || []); setMoves(c.data || []); setEstimates(d.data || []);
    const [bb, pp] = await Promise.all([supabase.from("job_budget").select("*"), supabase.from("purchase_orders").select("id,number,supplier,project_id,status,total,lines")]);
    setBudget(bb.data || []); setPos(pp.data || []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);
  const ctx = { costs, quotes, invoices, jobs, moves, estimates, budget };
  const rows = useMemo(() => projects.map(p => ({ p, f: projectFigures(p, ctx) })), [projects, costs, quotes, invoices, jobs, moves, estimates, budget]);
  const orphan = costs.filter(c => !c.project_id);
  const estimateFor = p => { const id = p.estimate_id || quotes.find(q => q.projectId === p.id && q.estimateId)?.estimateId; return estimates.find(e => e.id === id) || null; };
  const jobCardCosts = p => jobs.filter(x => x.project_id === p.id).flatMap(x => { const f = jobFigures(x, moves); return [{ category: "Labour", amount: f.lab }, { category: "Materials", amount: f.matCost }]; });
  const committedBy = p => { const o = {}; pos.filter(x => x.project_id === p.id && ["Ordered", "Received"].includes(x.status)).forEach(x => (x.lines || []).forEach(l => { const k = l.cat === "Purchases" ? "Materials" : l.cat || "Materials"; o[k] = (o[k] || 0) + n(l.qty) * n(l.cost); })); return o; };
  // first time a project's cost sheet is opened: import the estimate automatically
  useEffect(() => {
    const open = projects.find(p => p.id === pid); if (!open || !canEdit || loading) return;
    const est = estimateFor(open); if (!est || budget.some(r => r.project_id === open.id)) return;
    const lines = budgetFromEstimate(est).map(l => ({ ...l, project_id: open.id }));
    if (lines.length) supabase.from("job_budget").insert(lines).then(() => { setMsg(`Job cost sheet filled in automatically from estimate ${est.number}.`); load(); });
  }, [pid, loading, budget.length, estimates.length]);

  function resolve(type, id) {
    const proj = x => projects.find(p => p.id === x);
    if (type === "project") { const p = proj(id); if (!p) return null; const q = quotes.filter(x => x.projectId === p.id).sort((a, b) => String(b.issueDate).localeCompare(String(a.issueDate)))[0]; const i = invoices.filter(x => x.projectId === p.id)[0]; return { project_id: p.id, client_name: p.client_name || "", project_name: p.name, quote_ref: q?.reference || "", invoice_ref: i?.reference || "", job_ref: "", project_status: p.status }; }
    if (type === "quotation") { const q = quotes.find(x => x.id === id); if (!q) return null; const p = proj(q.projectId); const i = invoices.find(x => x.quoteRef === q.reference); return { project_id: q.projectId || null, quote_id: q.id, client_name: q.client, project_name: p?.name || q.project || "", quote_ref: q.reference || "", invoice_ref: i?.reference || "", job_ref: "", project_status: p?.status || "" }; }
    if (type === "invoice") { const i = invoices.find(x => x.id === id); if (!i) return null; const p = proj(i.projectId); return { project_id: i.projectId || null, invoice_id: i.id, client_name: i.client, project_name: p?.name || i.project || "", quote_ref: i.quoteRef || "", invoice_ref: i.reference || "", job_ref: "", project_status: p?.status || "" }; }
    const j = jobs.find(x => x.id === id); if (!j) return null; const p = proj(j.project_id);
    return { project_id: j.project_id || null, job_card_id: j.id, client_name: j.client_name || p?.client_name || "", project_name: p?.name || "", quote_ref: j.quote_ref || "", invoice_ref: j.invoice_ref || "", job_ref: j.number, project_status: p?.status || "" };
  }
  const options = type => type === "project" ? projects.map(p => [p.id, `${p.code ? p.code + " – " : ""}${p.name} (${p.client_name || "no client"})`])
    : type === "quotation" ? quotes.map(q => [q.id, `${q.reference || "—"} – ${q.client}${q.project ? " – " + q.project : ""}`])
    : type === "invoice" ? invoices.map(i => [i.id, `${i.reference || "—"} – ${i.client}${i.project ? " – " + i.project : ""}`])
    : jobs.map(j => [j.id, `${j.number} – ${j.title}`]);
  const inherited = form && form.target ? resolve(form.link_type, form.target) : null;

  async function save() {
    if (!form.target || !inherited) { setMsg("Choose what this cost is linked to (project, quotation, invoice or job card)."); return; }
    const qty = n(form.qty) || 1, unit = n(form.unit_cost);
    if (!unit) { setMsg("Enter the cost."); return; }
    const row = { link_type: form.link_type, project_id: inherited.project_id || null, quote_id: inherited.quote_id || null, invoice_id: inherited.invoice_id || null, job_card_id: inherited.job_card_id || null, client_name: inherited.client_name, project_name: inherited.project_name, quote_ref: inherited.quote_ref, invoice_ref: inherited.invoice_ref, job_ref: inherited.job_ref, project_status: inherited.project_status, category: form.category, description: form.description || "", supplier: form.supplier || "", qty, unit_cost: unit, amount: r2(qty * unit), cost_date: form.cost_date || todayISO(), created_by: userEmail || "" };
    const { error } = await supabase.from("job_costs").insert(row);
    if (error) { setMsg("Save failed: " + error.message); return; }
    setForm(null); setMsg("Cost recorded. The project figures are updated."); load();
  }
  async function remove(c) { if (!window.confirm("Delete this cost entry?")) return; await supabase.from("job_costs").delete().eq("id", c.id); load(); }
  const startForm = (link_type = "project", target = "") => setForm({ link_type, target, category: "Materials", description: "", supplier: "", qty: "1", unit_cost: "", cost_date: todayISO() });
  const reportDoc = (p, f) => ({ project: p, f, lines: f.entries });
  if (loading) return <Card>Loading job costing…</Card>;
  const open = projects.find(p => p.id === pid);
  const F = stable("jobcosting.jsx:F:103", ({ k, label, w = 150, type }) => <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label><input type={type || "text"} step="any" inputMode={type ? undefined : "text"} style={inputStyle} value={form[k] ?? ""} onChange={e => setForm({ ...form, [k]: e.target.value })} /></div>);
  const tot = rows.reduce((a, { f }) => ({ rev: a.rev + f.revenue, act: a.act + f.actual }), { rev: 0, act: 0 });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", gap: 8 }}>{[["profit", "Project profitability"], ["variance", "Estimated vs actual"], ["entries", "Cost entries"]].map(([k, l]) => <button key={k} onClick={() => { setView(k); setPid(null); }} className="ledger-btn" style={{ border: `1px solid ${view === k ? COLORS.brass : COLORS.line}`, background: view === k ? COLORS.brass : COLORS.field, color: view === k ? COLORS.onAccent : COLORS.ink, borderRadius: 999, padding: "7px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>{l}</button>)}</div>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 10, padding: "8px 12px", fontSize: 13, display: "flex", justifyContent: "space-between" }}><span>{msg}</span><button onClick={() => setMsg(null)} style={{ border: "none", background: "none", cursor: "pointer", color: COLORS.ink }}>✕</button></div>}

      {form && (
        <Card>
          <SectionTitle sub="Every cost must be linked to a project, quotation, invoice or job card. The client, project and numbers are filled in automatically.">Record a cost</SectionTitle>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 190px" }}><Label>Linked to</Label><select style={inputStyle} value={form.link_type} onChange={e => setForm({ ...form, link_type: e.target.value, target: "" })}>{Object.entries(LINKS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
            <div style={{ flex: "3 1 320px" }}><Label>{LINKS[form.link_type]} *</Label><select style={inputStyle} value={form.target} onChange={e => setForm({ ...form, target: e.target.value })}><option value="">Select…</option>{options(form.link_type).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          </div>
          {inherited && <div style={{ margin: "12px 0", padding: "10px 14px", background: COLORS.paperDark, borderRadius: 10, fontSize: 12, display: "flex", gap: 22, flexWrap: "wrap" }}>
            {[["Client", inherited.client_name], ["Project", inherited.project_name], ["Project status", inherited.project_status], ["Quotation", inherited.quote_ref], ["Invoice", inherited.invoice_ref], ["Job reference", inherited.job_ref]].map(([a, b]) => <div key={a}><div style={{ color: COLORS.textMute, textTransform: "uppercase", fontSize: 10 }}>{a}</div><b>{b || "—"}</b></div>)}
            {!inherited.project_id && <div style={{ color: COLORS.rust, flexBasis: "100%" }}>⚠ This {LINKS[form.link_type].toLowerCase()} is not linked to a project yet, so this cost will not appear in a project's profitability. Link the document to a project (edit it and choose the Project) for full tracking.</div>}
          </div>}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 160px" }}><Label>Cost type</Label><select style={inputStyle} value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{COST_CATS.map(c => <option key={c}>{c}</option>)}</select></div>
            <F k="description" label="Description" w={260} /><F k="supplier" label="Supplier / person" w={170} /><F k="qty" label="Quantity" w={90} /><F k="unit_cost" label="Cost each (R)" w={130} /><F k="cost_date" label="Date" w={150} type="date" />
          </div>
          <div style={{ marginTop: 8, fontSize: 13 }}>Amount: <b>{fmtMoney(n(form.qty || 1) * n(form.unit_cost))}</b></div>
          <div style={{ height: 12 }} /><div style={{ display: "flex", gap: 8 }}><Button onClick={save}>Save cost</Button><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button></div>
        </Card>
      )}

      {view === "profit" && !open && (
        <>
          <Card><div style={{ display: "flex", gap: 26, flexWrap: "wrap" }}><StatBlock label="Projects" value={String(projects.length)} /><StatBlock label="Revenue (all)" value={fmtMoney(tot.rev)} /><StatBlock label="Actual cost (all)" value={fmtMoney(tot.act)} color={COLORS.rust} /><StatBlock label="Gross profit (all)" value={fmtMoney(tot.rev - tot.act)} color={tot.rev - tot.act >= 0 ? COLORS.green : COLORS.rust} /></div></Card>
          <Card>
            <SectionTitle sub="Revenue = invoiced value, or the quoted value if nothing is invoiced yet (or the budget if nothing is quoted). Click a project for the full breakdown." right={<Button variant="secondary" onClick={() => downloadCSV("project-profitability.csv", [["Project", "Client", "Status", "Estimated cost", "Actual cost", "Quoted", "Invoiced", "Gross profit", "Margin %"], ...rows.map(({ p, f }) => [p.name, p.client_name, p.status, f.estimated ?? "", r2(f.actual), r2(f.quoted), r2(f.invoiced), r2(f.profit), isFinite(f.margin) ? r2(f.margin) : ""])])}>CSV</Button>}>Project profitability</SectionTitle>
            <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><Th>Project</Th><Th>Client</Th><Th>Status</Th><Th right>Estimated cost</Th><Th right>Actual cost</Th><Th right>Quoted</Th><Th right>Invoiced</Th><Th right>Gross profit</Th><Th right>Margin</Th></tr></thead>
              <tbody>{rows.map(({ p, f }) => <tr key={p.id}><Td><a href="#o" onClick={e => { e.preventDefault(); setPid(p.id); }} style={{ color: COLORS.brass, fontWeight: 600 }}>{p.name}</a><br /><small style={{ color: COLORS.textMute }}>{p.code}</small></Td><Td>{p.client_name}</Td><Td><Badge>{p.status}</Badge></Td>
                <Td right>{f.estimated == null ? "—" : fmtMoney(f.estimated)}</Td><Td right>{fmtMoney(f.actual)}{f.variance != null && f.variance > 0 && <><br /><small style={{ color: COLORS.rust }}>+{fmtMoney(f.variance)} over est.</small></>}</Td><Td right>{f.quoted ? fmtMoney(f.quoted) : "—"}</Td><Td right>{f.invoiced ? fmtMoney(f.invoiced) : "—"}</Td>
                <Td right><b style={{ color: f.profit >= 0 ? COLORS.green : COLORS.rust }}>{fmtMoney(f.profit)}</b></Td><Td right>{pct(f.margin)}</Td></tr>)}
                {!rows.length && <tr><Td><span style={{ color: COLORS.textMute }}>No projects yet. Create them from estimates in Steel Costing.</span></Td></tr>}</tbody>
            </table></div>
            {orphan.length > 0 && <div style={{ marginTop: 12, fontSize: 12, color: COLORS.rust }}>⚠ {orphan.length} cost entr{orphan.length > 1 ? "ies are" : "y is"} linked to a document that has no project ({fmtMoney(orphan.reduce((s, c) => s + n(c.amount), 0))}). See “Cost entries”.</div>}
          </Card>
        </>
      )}

      {view === "profit" && open && (() => { const f = projectFigures(open, ctx); return (
        <>
          <Card>
            <SectionTitle sub={`${open.client_name || "No client"} · ${open.status}${open.estimate_number ? " · from estimate " + open.estimate_number : ""}`} right={<Button variant="secondary" onClick={() => setPid(null)}>← All projects</Button>}>{open.name}</SectionTitle>
            <div style={{ display: "flex", gap: 26, flexWrap: "wrap", marginBottom: 12 }}>
              <StatBlock label="Estimated cost" value={f.estimated == null ? "—" : fmtMoney(f.estimated)} /><StatBlock label="Actual cost" value={fmtMoney(f.actual)} color={COLORS.rust} /><StatBlock label="Quoted value" value={fmtMoney(f.quoted)} /><StatBlock label="Invoiced value" value={fmtMoney(f.invoiced)} />
              <StatBlock label="Gross profit" value={fmtMoney(f.profit)} color={f.profit >= 0 ? COLORS.green : COLORS.rust} /><StatBlock label="Profit margin" value={pct(f.margin)} color={f.profit >= 0 ? COLORS.green : COLORS.rust} />
            </div>
            <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 12 }}>Profit is worked out on the {f.basis}. {f.variance != null && (f.variance > 0 ? `Actual cost is ${fmtMoney(f.variance)} OVER the estimate.` : `Actual cost is ${fmtMoney(-f.variance)} under the estimate.`)}</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{canEdit && <Button onClick={() => startForm("project", open.id)}>+ Record a cost</Button>}<Button variant="secondary" onClick={() => onPrint({ type: "projectReport", payload: reportDoc(open, f) })}>Print report</Button><Button variant="secondary" onClick={() => onSend({ kind: "report", ref: open.code || open.name, clientName: open.client_name, project: open.name, printTarget: { type: "projectReport", payload: reportDoc(open, f) }, filename: `Project report ${open.name}` })}>Send report</Button></div>
          </Card>
          <BudgetCard project={open} est={estimateFor(open)} rows={budget} actualByCat={actualByCategory(f.entries.concat(jobCardCosts(open)))} committed={committedBy(open)} canEdit={canEdit} reload={load} setMsg={setMsg} />
          <Card>
            <SectionTitle>Cost breakdown</SectionTitle>
            <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><Th>Type</Th><Th right>Cost</Th><Th right>% of actual</Th></tr></thead>
              <tbody>{Object.entries(f.byCat).map(([k, v]) => <tr key={k}><Td>{k}</Td><Td right>{fmtMoney(v)}</Td><Td right>{f.actual ? pct((v / f.actual) * 100) : "—"}</Td></tr>)}{!Object.keys(f.byCat).length && <tr><Td><span style={{ color: COLORS.textMute }}>No costs recorded yet.</span></Td></tr>}</tbody></table>
          </Card>
          <Card>
            <SectionTitle>Cost entries</SectionTitle>
            <CostTable list={f.entries} canEdit={canEdit} onDelete={remove} />
          </Card>
        </>); })()}

      {view === "variance" && <VarianceTab projects={projects} quotes={quotes} invoices={invoices} costs={costs} jobs={jobs} moves={moves} estimates={estimates} budget={budget} pos={pos} figures={p => projectFigures(p, ctx)} />}

      {view === "entries" && (() => {
        const list = applyFilter(costs, flt, "cost_date", "client_name", ["description", "supplier", "project_name", "quote_ref", "invoice_ref", "job_ref", "category"]);
        return (
          <Card>
            <SectionTitle right={<div style={{ display: "flex", gap: 8 }}>{canEdit && <Button onClick={() => startForm()}>+ Record a cost</Button>}<Button variant="secondary" onClick={() => downloadCSV("job-costs.csv", [["Date", "Type", "Description", "Supplier", "Client", "Project", "Quotation", "Invoice", "Job", "Qty", "Cost each", "Amount"], ...list.map(c => [c.cost_date, c.category, c.description, c.supplier, c.client_name, c.project_name, c.quote_ref, c.invoice_ref, c.job_ref, c.qty, c.unit_cost, c.amount])])}>CSV</Button></div>}>All cost entries</SectionTitle>
            <FilterBar f={flt} setF={setFlt} names={costs.map(c => c.client_name)} total={costs.length} shown={list.length} textPlaceholder="Search description, project, number…" extra={<span style={{ fontSize: 12, color: COLORS.textMute }}>Total shown: <b>{fmtMoney(list.reduce((s, c) => s + n(c.amount), 0))}</b></span>} />
            <CostTable list={list} canEdit={canEdit} onDelete={remove} showLinks />
          </Card>
        );
      })()}
    </div>
  );
}

function CostTable({ list, canEdit, onDelete, showLinks }) {
  return (
    <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead><tr><Th>Date</Th><Th>Type</Th><Th>Description</Th>{showLinks && <><Th>Client</Th><Th>Project</Th><Th>Linked to</Th></>}<Th right>Qty</Th><Th right>Amount</Th><Th></Th></tr></thead>
      <tbody>{list.map(c => <tr key={c.id}><Td><span className="ledger-mono">{c.cost_date}</span></Td><Td><Badge>{c.category}</Badge></Td><Td>{c.description}{c.supplier && <><br /><small style={{ color: COLORS.textMute }}>{c.supplier}</small></>}</Td>
        {showLinks && <><Td>{c.client_name}</Td><Td>{c.project_name || <span style={{ color: COLORS.rust }}>no project</span>}</Td><Td><small>{[c.quote_ref, c.invoice_ref, c.job_ref].filter(Boolean).join(" · ") || LINKS[c.link_type]}</small></Td></>}
        <Td right>{c.qty}</Td><Td right><b>{fmtMoney(c.amount)}</b></Td><Td>{canEdit && <Button variant="danger" style={{ padding: "2px 10px" }} onClick={() => onDelete(c)}>✕</Button>}</Td></tr>)}
        {!list.length && <tr><Td><span style={{ color: COLORS.textMute }}>No cost entries.</span></Td></tr>}</tbody>
    </table></div>
  );
}

export function ProjectReportDoc({ project, f, lines }) {
  const c = { padding: "4px 6px", borderBottom: `1px solid ${COLORS.line}`, fontSize: 11 }, r = { ...c, textAlign: "right" };
  const box = (a, b, col) => <div style={{ flex: 1, border: `1px solid ${COLORS.line}`, borderRadius: 6, padding: "6px 8px" }}><div style={{ fontSize: 9, textTransform: "uppercase", color: COLORS.textMute }}>{a}</div><div style={{ fontSize: 14, fontWeight: 700, color: col }}>{b}</div></div>;
  return (
    <div>
      <div className="ledger-serif" style={{ fontSize: 22, fontWeight: 700 }}>Project report</div>
      <div style={{ fontSize: 15, fontWeight: 600 }}>{project.name}</div>
      <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 12 }}>{project.client_name} · {project.code} · {project.status}{project.estimate_number ? ` · estimate ${project.estimate_number}` : ""} · {todayISO()}</div>
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>{box("Estimated cost", f.estimated == null ? "—" : fmtMoney(f.estimated))}{box("Actual cost", fmtMoney(f.actual))}{box("Quoted", fmtMoney(f.quoted))}{box("Invoiced", fmtMoney(f.invoiced))}</div>
      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>{box("Gross profit", fmtMoney(f.profit), f.profit >= 0 ? COLORS.green : COLORS.rust)}{box("Profit margin", pct(f.margin), f.profit >= 0 ? COLORS.green : COLORS.rust)}<div style={{ flex: 2, fontSize: 10, color: COLORS.textMute, alignSelf: "center" }}>Profit worked out on the {f.basis}.</div></div>
      <div style={{ fontWeight: 700, margin: "8px 0 4px" }}>Cost breakdown</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}><tbody>{Object.entries(f.byCat).map(([k, v]) => <tr key={k}><td style={c}>{k}</td><td style={r}>{fmtMoney(v)}</td></tr>)}</tbody></table>
      <div style={{ fontWeight: 700, margin: "12px 0 4px" }}>Cost entries</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}><tbody>{lines.map(l => <tr key={l.id}><td style={c}>{l.cost_date}</td><td style={c}>{l.category}</td><td style={c}>{l.description} {l.supplier ? `(${l.supplier})` : ""}</td><td style={r}>{fmtMoney(l.amount)}</td></tr>)}{!lines.length && <tr><td style={c}>No entries</td></tr>}</tbody></table>
    </div>
  );
}
