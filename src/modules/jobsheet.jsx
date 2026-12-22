import React, { useState, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { COLORS, Card, SectionTitle, StatBlock, Button, Th, Td, Badge, inputStyle, fmtMoney, toNum, downloadCSV, stable} from "../ui.jsx";
import { calcEstimate } from "./steelCalc.js";
import { jobFigures } from "./jobs.jsx";

const n = toNum;
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
export const BUDGET_CATS = ["Materials", "Galvanising", "Consumables", "Labour", "Transport", "Equipment", "Subcontractor", "Other", "Markup"];
const CONSUMABLE = /consum|weld|electrode|disc|gas|paint|primer|grind|cutting|abrasive|thinner/i;
const TRANSPORT = /transport|deliver|fuel|travel|freight|courier|crane|truck|hiab/i;
const pctF = v => (isFinite(v) ? v.toFixed(1) + "%" : "—");

// Turns an estimate into job cost sheet lines (material quantities and costs, galvanising, labour hours and rates,
// transport, consumables, equipment, subcontractors, and the markup as planned margin).
export function budgetFromEstimate(est) {
  const C = calcEstimate({ ...est, secs: est.secs || [] }, 0);
  const lines = [];
  const multi = (est.secs || []).length > 1;
  const add = (cat, sec, desc, qty, unit, cost) => { if (!(Math.abs(cost) > 0.004)) return; const q = n(qty) || 1; lines.push({ category: cat, description: (multi ? sec.name + ": " : "") + desc, qty: r2(q), unit, unit_cost: r2(cost / q), amount: r2(cost), source: "estimate", est_ref: est.number || "" }); };
  (est.secs || []).forEach((s, si) => {
    const c = C.cs[si];
    s.mats.forEach((l, i) => add("Materials", s, l.desc, l.unit === "pc" ? l.qty : c.m[i].kg, l.unit === "pc" ? "pc" : "kg", c.m[i].cost));
    s.mats.forEach((l, i) => l.galv && add("Galvanising", s, "Galvanising – " + l.desc, c.m[i].kg, "kg", c.m[i].galv));
    s.cust.forEach((l, i) => { const cat = TRANSPORT.test(l.desc) ? "Transport" : CONSUMABLE.test(l.desc) ? "Consumables" : "Materials"; add(cat, s, l.desc, l.qty, l.unit, c.c[i].cost); if (l.galv) add("Galvanising", s, "Galvanising – " + l.desc, l.kg, "kg", c.c[i].galv); });
    s.lab.forEach((l, i) => add(l.cat === "Transport" ? "Transport" : "Labour", s, `${l.desc} (${l.cat})`, l.qty, l.unit, c.lab[i].cost));
    s.eq.forEach((l, i) => add("Equipment", s, l.desc, l.qty, l.unit, c.eq[i].cost));
    s.sub.forEach((l, i) => add("Subcontractor", s, l.desc + (l.sup ? " – " + l.sup : ""), 1, "lump", c.sub[i].cost));
    add("Markup", s, `Planned markup (${s.markup}%)`, 1, "lump", c.t.markup);
  });
  return lines.map((l, i) => ({ ...l, sort: i }));
}
const actualCat = c => (c === "Purchases" ? "Materials" : BUDGET_CATS.includes(c) ? c : "Other");
export const budgetCost = rows => r2(rows.filter(r => r.category !== "Markup").reduce((s, r) => s + n(r.amount), 0));

// Job cost sheet for one project: budget imported from the estimate (editable) vs actual and committed purchase orders
export function BudgetCard({ project, est, rows, actualByCat, committed, canEdit, reload, setMsg, onPrint }) {
  const mine = rows.filter(r => r.project_id === project.id).sort((a, b) => n(a.sort) - n(b.sort));
  const [edit, setEdit] = useState(null);
  async function importEst(replace) {
    if (!est) { setMsg("This project has no estimate linked to it (create the project from an estimate, or link the estimate to the quotation)."); return; }
    if (replace && mine.some(r => r.source === "estimate") && !window.confirm("Replace the imported estimate lines with a fresh import? Lines you added manually are kept.")) return;
    if (replace) await supabase.from("job_budget").delete().eq("project_id", project.id).eq("source", "estimate");
    const lines = budgetFromEstimate(est).map(l => ({ ...l, project_id: project.id }));
    const { error } = await supabase.from("job_budget").insert(lines);
    setMsg(error ? "Import failed: " + error.message + " — has the Phase 10 SQL been run?" : `Imported ${lines.length} line(s) from estimate ${est.number}. You can edit any figure.`); reload();
  }
  async function saveRow(r) {
    const amount = r2(n(r.qty) * n(r.unit_cost));
    const row = { project_id: project.id, category: r.category, description: r.description, qty: n(r.qty), unit: r.unit || "", unit_cost: n(r.unit_cost), amount, source: r.source || "manual", est_ref: r.est_ref || "", sort: r.sort ?? mine.length };
    const { error } = r.id ? await supabase.from("job_budget").update(row).eq("id", r.id) : await supabase.from("job_budget").insert(row);
    if (error) setMsg("Save failed: " + error.message); else { setEdit(null); reload(); }
  }
  async function del(r) { await supabase.from("job_budget").delete().eq("id", r.id); reload(); }
  const bud = budgetCost(mine), markup = r2(mine.filter(r => r.category === "Markup").reduce((s, r) => s + n(r.amount), 0));
  const cats = BUDGET_CATS.filter(c => c !== "Markup");
  const cmp = cats.map(c => { const b = r2(mine.filter(r => r.category === c).reduce((s, r) => s + n(r.amount), 0)); const a = r2(actualByCat[c] || 0); const k = r2(committed[c] || 0); return { c, b, a, k, v: r2(a - b) }; }).filter(x => x.b || x.a || x.k);
  const totA = cmp.reduce((s, x) => s + x.a, 0), totK = cmp.reduce((s, x) => s + x.k, 0);
  const F = (k, w, ph, right) => <input style={{ ...inputStyle, width: w, padding: "4px 6px", textAlign: right ? "right" : "left" }} placeholder={ph} value={edit[k] ?? ""} onChange={e => setEdit({ ...edit, [k]: e.target.value.replace(right ? "," : "§", ".") })} />;
  return (
    <Card>
      <SectionTitle sub={est ? `Imported from estimate ${est.number}. Edit any quantity or cost; "Replace from estimate" re-imports the estimate lines.` : "No estimate is linked to this project – add the budget lines yourself."} right={<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{canEdit && <Button data-testid="import-est" onClick={() => importEst(mine.some(r => r.source === "estimate"))}>{mine.some(r => r.source === "estimate") ? "Replace from estimate" : "Import from estimate"}</Button>}{canEdit && <Button variant="secondary" onClick={() => setEdit({ category: "Materials", description: "", qty: "1", unit: "", unit_cost: "", source: "manual" })}>+ Add line</Button>}</div>}>Job cost sheet</SectionTitle>
      <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginBottom: 12 }}>
        <StatBlock label="Budget cost" value={fmtMoney(bud)} /><StatBlock label="Actual cost" value={fmtMoney(totA)} color={COLORS.rust} /><StatBlock label="Committed (purchase orders)" value={fmtMoney(totK)} /><StatBlock label="Variance (actual − budget)" value={fmtMoney(totA - bud)} color={totA > bud ? COLORS.rust : COLORS.green} /><StatBlock label="Planned markup" value={fmtMoney(markup)} />
      </div>
      {edit && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "8px 0 12px", padding: 10, background: COLORS.field, borderRadius: 8 }}>
        <select style={{ ...inputStyle, width: 140, padding: "4px 6px" }} value={edit.category} onChange={e => setEdit({ ...edit, category: e.target.value })}>{BUDGET_CATS.map(c => <option key={c}>{c}</option>)}</select>
        {F("description", 260, "Description")}{F("qty", 70, "Qty", true)}{F("unit", 70, "Unit")}{F("unit_cost", 100, "Cost each", true)}
        <Button onClick={() => saveRow(edit)}>Save line</Button><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button></div>}
      <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr><Th>Type</Th><Th>Description</Th><Th right>Qty</Th><Th>Unit</Th><Th right>Cost each</Th><Th right>Amount</Th><Th></Th></tr></thead>
        <tbody>{mine.map(r => <tr key={r.id}><Td><Badge>{r.category}</Badge></Td><Td>{r.description}{r.source === "manual" && <small style={{ color: COLORS.textMute }}> (added by hand)</small>}</Td><Td right>{r.qty}</Td><Td>{r.unit}</Td><Td right>{fmtMoney(r.unit_cost)}</Td><Td right><b>{fmtMoney(r.amount)}</b></Td>
          <Td style={{ whiteSpace: "nowrap" }}>{canEdit && <><Button variant="secondary" style={{ padding: "2px 10px", marginRight: 4 }} onClick={() => setEdit({ ...r, qty: String(r.qty), unit_cost: String(r.unit_cost) })}>Edit</Button><Button variant="danger" style={{ padding: "2px 10px" }} onClick={() => del(r)}>✕</Button></>}</Td></tr>)}
          {!mine.length && <tr><Td><span style={{ color: COLORS.textMute }}>No budget lines yet.</span></Td></tr>}</tbody>
      </table></div>
      {cmp.length > 0 && <>
        <div style={{ fontWeight: 700, margin: "16px 0 6px" }}>Budget vs actual by cost type</div>
        <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><Th>Cost type</Th><Th right>Budget</Th><Th right>Actual</Th><Th right>Committed (POs)</Th><Th right>Variance</Th><Th right>%</Th></tr></thead>
          <tbody>{cmp.map(x => <tr key={x.c}><Td>{x.c}</Td><Td right>{fmtMoney(x.b)}</Td><Td right>{fmtMoney(x.a)}</Td><Td right>{x.k ? fmtMoney(x.k) : "—"}</Td><Td right><b style={{ color: x.v > 0 ? COLORS.rust : COLORS.green }}>{fmtMoney(x.v)}</b></Td><Td right>{x.b ? pctF((x.v / x.b) * 100) : "—"}</Td></tr>)}
            <tr><Td><b>Total</b></Td><Td right><b>{fmtMoney(bud)}</b></Td><Td right><b>{fmtMoney(totA)}</b></Td><Td right><b>{fmtMoney(totK)}</b></Td><Td right><b>{fmtMoney(totA - bud)}</b></Td><Td right>{bud ? pctF(((totA - bud) / bud) * 100) : "—"}</Td></tr></tbody></table></>}
    </Card>
  );
}
export const actualByCategory = entries => { const o = {}; entries.forEach(c => { const k = actualCat(c.category); o[k] = (o[k] || 0) + n(c.amount); }); return o; };

// Estimated vs actual / profit, grouped by project, quotation, job or client
export function VarianceTab({ projects, quotes, invoices, costs, jobs, moves, estimates, budget, pos, figures }) {
  const [by, setBy] = useState("project");
  const budOf = p => { const b = budget.filter(r => r.project_id === p.id); return b.length ? budgetCost(b) : figures(p).estimated; };
  const rows = useMemo(() => {
    if (by === "project") return projects.map(p => { const f = figures(p); const e = budOf(p); return { key: p.id, name: p.name, sub: p.client_name, est: e, act: f.actual, rev: f.revenue }; });
    if (by === "quotation") return quotes.filter(q => q.status !== "declined").map(q => {
      const est = estimates.find(e => e.id === q.estimateId); const dEst = est ? calcEstimate({ ...est, secs: est.secs || [] }, 0).t.direct : null;
      const proj = projects.find(p => p.id === q.projectId); const siblings = quotes.filter(x => x.projectId === q.projectId && x.status !== "declined");
      const own = costs.filter(c => c.quote_id === q.id).reduce((s, c) => s + n(c.amount), 0);
      const act = own || (proj && siblings.length === 1 ? figures(proj).actual : 0);
      return { key: q.id, name: q.reference || "—", sub: `${q.client}${q.project ? " – " + q.project : ""}`, est: dEst, act, rev: n(q.amount) };
    });
    if (by === "job") return jobs.map(j => {
      const f = jobFigures(j, moves); const extra = costs.filter(c => c.job_card_id === j.id).reduce((s, c) => s + n(c.amount), 0);
      const proj = projects.find(p => p.id === j.project_id); const sib = jobs.filter(x => x.project_id === j.project_id); const sq = sib.reduce((s, x) => s + n(x.quoted), 0);
      const pb = proj ? budOf(proj) : null; const est = pb == null ? null : r2(sq > 0 ? pb * (n(j.quoted) / sq) : pb / (sib.length || 1));
      return { key: j.id, name: j.number, sub: `${j.title} · ${j.client_name || ""}`, est, act: f.cost + extra, rev: n(j.quoted) };
    });
    const m = {}; projects.forEach(p => { const f = figures(p); const e = budOf(p); const k = p.client_name || "(no client)"; const o = (m[k] = m[k] || { key: k, name: k, sub: "", est: 0, act: 0, rev: 0, hasEst: false }); if (e != null) { o.est += e; o.hasEst = true; } o.act += f.actual; o.rev += f.revenue; });
    return Object.values(m).map(o => ({ ...o, est: o.hasEst ? o.est : null }));
  }, [by, projects, quotes, costs, jobs, moves, estimates, budget, invoices]);
  const tot = rows.reduce((a, r) => ({ est: a.est + n(r.est), act: a.act + r.act, rev: a.rev + r.rev }), { est: 0, act: 0, rev: 0 });
  const poOpen = pos.filter(p => ["Ordered", "Received"].includes(p.status)).reduce((s, p) => s + n(p.total), 0);
  return (
    <Card>
      <SectionTitle sub="Estimated cost (job cost sheet or estimate) against actual cost, with profit or loss on the quoted / invoiced value." right={<Button variant="secondary" onClick={() => downloadCSV(`estimated-vs-actual-${by}.csv`, [["Name", "Detail", "Estimated cost", "Actual cost", "Variance", "Revenue", "Profit / loss"], ...rows.map(r => [r.name, r.sub, r.est ?? "", r.act, r.est == null ? "" : r2(r.act - r.est), r.rev, r2(r.rev - r.act)])])}>Export CSV</Button>}>Estimated vs actual</SectionTitle>
      <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>{[["project", "Per project"], ["quotation", "Per quotation"], ["job", "Per job"], ["client", "Per client"]].map(([k, l]) => <Button key={k} data-testid={"by-" + k} variant={by === k ? "primary" : "secondary"} onClick={() => setBy(k)}>{l}</Button>)}</div>
      <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginBottom: 12 }}><StatBlock label="Estimated cost" value={fmtMoney(tot.est)} /><StatBlock label="Actual cost" value={fmtMoney(tot.act)} color={COLORS.rust} /><StatBlock label="Profit / loss" value={fmtMoney(tot.rev - tot.act)} color={tot.rev - tot.act >= 0 ? COLORS.green : COLORS.rust} />{poOpen > 0 && <StatBlock label="Open purchase orders" value={fmtMoney(poOpen)} />}</div>
      <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr><Th>{by === "client" ? "Client" : by === "project" ? "Project" : by === "quotation" ? "Quotation" : "Job"}</Th><Th right>Estimated cost</Th><Th right>Actual cost</Th><Th right>Variance</Th><Th right>Revenue</Th><Th right>Profit / loss</Th><Th right>Margin</Th></tr></thead>
        <tbody>{rows.map(r => { const v = r.est == null ? null : r2(r.act - r.est), pl = r2(r.rev - r.act);
          return <tr key={r.key}><Td><b>{r.name}</b>{r.sub && <><br /><small style={{ color: COLORS.textMute }}>{r.sub}</small></>}</Td><Td right>{r.est == null ? "—" : fmtMoney(r.est)}</Td><Td right>{fmtMoney(r.act)}</Td><Td right>{v == null ? "—" : <b style={{ color: v > 0 ? COLORS.rust : COLORS.green }}>{fmtMoney(v)}</b>}</Td><Td right>{fmtMoney(r.rev)}</Td><Td right><b style={{ color: pl >= 0 ? COLORS.green : COLORS.rust }}>{fmtMoney(pl)}</b></Td><Td right>{r.rev ? pctF((pl / r.rev) * 100) : "—"}</Td></tr>; })}
          {!rows.length && <tr><Td><span style={{ color: COLORS.textMute }}>Nothing to show yet.</span></Td></tr>}</tbody></table></div>
    </Card>
  );
}
