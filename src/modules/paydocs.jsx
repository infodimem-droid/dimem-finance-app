import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { COLORS, Card, SectionTitle, Button, Label, inputStyle, fmtMoney, toNum, downloadCSV } from "../ui.jsx";
import { useBranding } from "../branding.jsx";
import { taxYearOf } from "./payrollCalc.js";
import { DOC_TYPES, DOC_LABEL, BUILDERS, recalcModel, modelTotal, periodLabel } from "./payrollDocs.js";

const n = toNum;

// Shows (and optionally lets the user edit) one document model. Used on screen and for printing / PDF.
export function PayDocView({ model, editing, onChange }) {
  const upd = fn => { const m = JSON.parse(JSON.stringify(model)); fn(m); onChange && onChange(recalcModel(m)); };
  const fs = model.wide ? 9.5 : 11.5;
  const cell = { padding: "4px 6px", borderBottom: `1px solid ${COLORS.line}`, fontSize: fs, verticalAlign: "top" };
  const inp = { ...inputStyle, padding: "3px 5px", fontSize: fs, width: "100%", boxSizing: "border-box" };
  return (
    <div className="pay-doc">
      <div className="ledger-serif" style={{ fontSize: 22, fontWeight: 700 }}>{model.title}</div>
      <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 14 }}>{model.subtitle}</div>
      {model.sections.map((s, si) => {
        if (s.kind === "kv") return (
          <div key={si} style={{ marginBottom: 14, breakInside: "avoid" }}>
            {s.title && <div style={{ fontWeight: 700, fontSize: 12, borderBottom: `1px solid ${COLORS.ink}`, marginBottom: 4 }}>{s.title}</div>}
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${s.cols || 2}, minmax(0, 1fr))`, columnGap: 18 }}>
              {s.rows.map((r, ri) => (
                <div key={ri} style={{ display: "flex", gap: 8, padding: "3px 0", borderBottom: `1px solid ${COLORS.line}`, fontSize: fs }}>
                  <span style={{ width: "42%", color: COLORS.textMute, flexShrink: 0 }}>{r.k}</span>
                  {editing ? <input data-testid="kv-input" style={inp} value={r.v} onChange={e => upd(m => { m.sections[si].rows[ri].v = e.target.value; })} /> : <span style={{ fontWeight: 600, wordBreak: "break-word" }}>{r.v}</span>}
                </div>))}
            </div>
          </div>);
        if (s.kind === "table") return (
          <div key={si} style={{ marginBottom: 14 }}>
            {s.title && <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 4 }}>{s.title}</div>}
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>{s.columns.map(c => <th key={c.key} style={{ ...cell, textAlign: c.align || "left", color: COLORS.textMute, fontWeight: 600, borderBottom: `2px solid ${COLORS.ink}` }}>{c.label}</th>)}{editing && <th style={cell}></th>}</tr></thead>
              <tbody>
                {s.rows.map((r, ri) => (
                  <tr key={ri}>{s.columns.map(c => (
                    <td key={c.key} style={{ ...cell, textAlign: c.align || "left", whiteSpace: c.money ? "nowrap" : "normal" }} className={c.money ? "ledger-mono" : ""}>
                      {editing && !c.calc ? <input data-testid="cell-input" style={{ ...inp, textAlign: c.align || "left", minWidth: c.money ? 70 : 60 }} value={r[c.key] ?? ""} onChange={e => upd(m => { m.sections[si].rows[ri][c.key] = c.money ? e.target.value.replace(",", ".") : e.target.value; })} /> : c.money ? fmtMoney(n(r[c.key])) : String(r[c.key] ?? "")}
                    </td>))}
                    {editing && <td style={cell}><button type="button" onClick={() => upd(m => { m.sections[si].rows.splice(ri, 1); })} style={{ border: 0, background: "none", color: COLORS.rust, cursor: "pointer" }}>✕</button></td>}
                  </tr>))}
                {s.total && <tr>{s.columns.map((c, ci) => <td key={c.key} style={{ ...cell, textAlign: c.align || "left", fontWeight: 700, borderTop: `2px solid ${COLORS.ink}` }} className={c.money ? "ledger-mono" : ""}>
                  {ci === 0 ? s.total.label : s.total.sum.includes(c.key) ? (c.money ? fmtMoney(modelTotal(s, c.key)) : modelTotal(s, c.key)) : ""}</td>)}{editing && <td style={cell}></td>}</tr>}
              </tbody>
            </table>
            {editing && <button type="button" onClick={() => upd(m => { m.sections[si].rows.push(Object.fromEntries(s.columns.map(c => [c.key, c.money ? 0 : ""]))); })} style={{ border: 0, background: "none", color: COLORS.brass, cursor: "pointer", fontSize: 12, marginTop: 4 }}>+ Add row</button>}
            {s.note && <div style={{ fontSize: 10.5, color: COLORS.textMute, marginTop: 4 }}>{s.note}</div>}
          </div>);
        if (s.kind === "text") return (
          <div key={si} style={{ marginBottom: 12 }}>
            {s.title && <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 3 }}>{s.title}</div>}
            {editing ? <textarea data-testid="text-input" style={{ ...inp, minHeight: 70 }} value={s.text} onChange={e => upd(m => { m.sections[si].text = e.target.value; })} /> : <div style={{ fontSize: fs, whiteSpace: "pre-line" }}>{s.text}</div>}
          </div>);
        if (s.kind === "sign") return (
          <div key={si} style={{ display: "flex", gap: 30, flexWrap: "wrap", marginTop: 34 }}>
            {s.labels.map((l, li) => <div key={li} style={{ flex: "1 1 180px", borderTop: `1px solid ${COLORS.ink}`, paddingTop: 4, fontSize: 11, color: COLORS.textMute }}>{l}</div>)}
          </div>);
        return null;
      })}
    </div>
  );
}

export function PayDocsPrint({ models }) {
  return <div>{models.map((m, i) => <div key={i} style={i ? { pageBreakBefore: "always", breakBefore: "page" } : null}><PayDocView model={m} /></div>)}</div>;
}

const keyOf = (type, p) => `${type}|${p.period || p.taxYear || p.year || ""}${p.half ? "|" + p.half : ""}|${p.employeeId || ""}${p.mode ? "|" + p.mode : ""}`;

const curPeriod = () => { const d = new Date(); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

export function ReportsTab({ deds = [], hist = [], employees, leave, runs, employer, settings, canEdit, onPrint, onSend, setMsg, userEmail }) {
  const B = useBranding();
  const [slips, setSlips] = useState([]);
  const [saved, setSaved] = useState([]);
  const [group, setGroup] = useState("sars");
  const [type, setType] = useState("emp201");
  const [period, setPeriod] = useState(curPeriod());
  const [taxYear, setTaxYear] = useState(taxYearOf(curPeriod()));
  const [year, setYear] = useState(new Date().getFullYear());
  const [employeeId, setEmployeeId] = useState("");
  const [half, setHalf] = useState("annual");
  const [mode, setMode] = useState("month");
  const [model, setModel] = useState(null);
  const [multi, setMulti] = useState(null);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [q, setQ] = useState("");

  async function loadAll() {
    const [a, b] = await Promise.all([supabase.from("payslips").select("*").limit(10000), supabase.from("hr_documents").select("*").order("updated_at", { ascending: false })]);
    const byRun = Object.fromEntries(runs.map(r => [r.id, r]));
    setSlips((a.data || []).filter(s => byRun[s.run_id]).map(s => ({ ...s, period: byRun[s.run_id].period, run_status: byRun[s.run_id].status, items: Array.isArray(s.items) ? s.items : [] })));
    if (!b.error) setSaved(b.data || []);
  }
  useEffect(() => { loadAll(); }, [runs.length]);
  useEffect(() => { if (!employeeId && employees.length) setEmployeeId(employees[0].id); }, [employees]);

  const ctx = useMemo(() => ({ employer: employer || {}, branding: B, employees, leave, runs, slips, settings, deds, hist }), [employer, B, employees, leave, runs, slips, settings, deds, hist]);
  const entry = DOC_TYPES[group].docs.find(d => d[0] === type) || DOC_TYPES[group].docs[0];
  const pk = entry[2];
  const needs = { month: pk === "month" || (pk === "month-or-year" && mode === "month"), year: ["year", "year+emp", "year+half"].includes(pk) || (pk === "month-or-year" && mode === "year"), calyear: pk === "calyear", emp: ["emp", "year+emp"].includes(pk), half: pk === "year+half" };
  const params = { period: needs.month ? period : undefined, taxYear: needs.year ? Number(taxYear) : undefined, year: needs.calyear ? Number(year) : undefined, employeeId: needs.emp ? employeeId : undefined, half: needs.half ? half : undefined, mode: pk === "month-or-year" ? mode : undefined };
  if (pk === "month-or-year") { params.period = mode === "month" ? period : undefined; params.taxYear = mode === "year" ? Number(taxYear) : undefined; }
  const key = keyOf(type, params);

  function build() {
    if (type === "irp5all") return null;
    return BUILDERS[type](ctx, params);
  }
  function generate(fresh) {
    setMulti(null);
    if (type === "irp5all") {
      const ms = employees.filter(e => slips.some(s => s.employee_id === e.id && taxYearPeriodsHas(s.period, Number(taxYear)))).map(e => BUILDERS.irp5(ctx, { taxYear: Number(taxYear), employeeId: e.id }));
      setMulti(ms); setModel(null); setEditing(false); setIsSaved(false);
      if (!ms.length) setMsg("No payslips found for this tax year yet.");
      return;
    }
    const savedDoc = !fresh && saved.find(d => d.doc_key === key);
    if (savedDoc) { setModel(savedDoc.data); setIsSaved(true); setMsg(`Showing the saved version (last saved ${new Date(savedDoc.updated_at).toLocaleString()}). Press "Refresh from payroll" to rebuild it from the latest payroll data.`); }
    else { setModel(build()); setIsSaved(false); }
    setDirty(false); setEditing(false);
  }
  async function save(m = model, k = key, params2 = params, t = type) {
    const row = { doc_key: k, doc_type: t, period: params2.period || String(params2.taxYear || params2.year || ""), employee_id: params2.employeeId || null, title: `${m.title} – ${m.subtitle}`, data: m, updated_by: userEmail || "", updated_at: new Date().toISOString() };
    const { error } = await supabase.from("hr_documents").upsert(row, { onConflict: "doc_key" });
    if (error) { setMsg("Could not save: " + error.message + " — has the Phase 9 SQL been run?"); return false; }
    return true;
  }
  async function saveClick() { if (await save()) { setDirty(false); setIsSaved(true); setMsg("Document saved. You can open it again from 'Saved documents' below."); loadAll(); } }
  async function saveAll() {
    let c = 0;
    for (const m of multi) { if (await save(m, keyOf("irp5", { taxYear: m.taxYear, employeeId: m.employeeId }), { taxYear: m.taxYear, employeeId: m.employeeId }, "irp5")) c++; }
    setMsg(`${c} certificate(s) saved.`); loadAll();
  }
  async function del(d) { if (!window.confirm("Delete this saved document? (You can always generate it again from payroll.)")) return; await supabase.from("hr_documents").delete().eq("id", d.id); loadAll(); }
  const empFor = m => employees.find(e => e.id === m.employeeId);
  const printIt = ms => onPrint({ type: "payDoc", payload: { models: ms } });
  const sendIt = m => onSend({ kind: "payroll", ref: m.title, clientName: empFor(m)?.full_name || (employer?.contact_person || B.name || ""), clientEmail: empFor(m)?.email || employer?.contact_email || "", project: m.subtitle, printTarget: { type: "payDoc", payload: { models: [m] } }, filename: `${m.title} ${m.subtitle}` });
  const csv = m => downloadCSV(`${m.title} ${m.subtitle}.csv`.replace(/[^A-Za-z0-9 ._-]+/g, ""), m.sections.flatMap(s => s.kind === "table" ? [[s.title || ""], s.columns.map(c => c.label), ...s.rows.map(r => s.columns.map(c => r[c.key])), s.total ? [s.total.label, ...s.columns.slice(1).map(c => (s.total.sum.includes(c.key) ? modelTotal(s, c.key) : ""))] : [], []] : s.kind === "kv" ? [[s.title || ""], ...s.rows.map(r => [r.k, r.v]), []] : []));
  const years = [2027, 2026, 2025, 2028, 2024, 2023, 2022, 2021];
  const f = (w, c) => <div style={{ flex: `0 0 ${w}px` }}>{c}</div>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Card>
        <SectionTitle sub="Documents are filled in automatically from your employee records and payroll. You can edit them, save them, print, save as PDF or e-mail them.">Payroll, HR & SARS reports</SectionTitle>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {Object.entries(DOC_TYPES).map(([k, g]) => <Button key={k} variant={group === k ? "primary" : "secondary"} onClick={() => { setGroup(k); setType(g.docs[0][0]); setModel(null); setMulti(null); }}>{g.label}</Button>)}
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 300px" }}><Label>Document</Label><select data-testid="doc-type" style={inputStyle} value={type} onChange={e => { setType(e.target.value); setModel(null); setMulti(null); }}>{DOC_TYPES[group].docs.map(d => <option key={d[0]} value={d[0]}>{d[1]}</option>)}</select></div>
          {pk === "month-or-year" && f(150, <><Label>Cover</Label><select style={inputStyle} value={mode} onChange={e => setMode(e.target.value)}><option value="month">One month</option><option value="year">Whole tax year</option></select></>)}
          {needs.month && f(170, <><Label>Month</Label><input data-testid="doc-month" type="month" style={inputStyle} value={period} onChange={e => setPeriod(e.target.value)} /></>)}
          {needs.year && f(170, <><Label>Tax year (ends Feb)</Label><select data-testid="doc-year" style={inputStyle} value={taxYear} onChange={e => setTaxYear(e.target.value)}>{years.map(y => <option key={y} value={y}>{y} (Mar {y - 1} – Feb {y})</option>)}</select></>)}
          {needs.calyear && f(120, <><Label>Year</Label><input type="number" style={inputStyle} value={year} onChange={e => setYear(e.target.value)} /></>)}
          {needs.half && f(190, <><Label>Reconciliation</Label><select style={inputStyle} value={half} onChange={e => setHalf(e.target.value)}><option value="interim">Interim (March–August)</option><option value="annual">Annual (March–February)</option></select></>)}
          {needs.emp && <div style={{ flex: "1 1 220px" }}><Label>Employee</Label><select data-testid="doc-emp" style={inputStyle} value={employeeId} onChange={e => setEmployeeId(e.target.value)}>{employees.map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}</select></div>}
          <Button data-testid="doc-generate" onClick={() => generate(false)}>Open document</Button>
        </div>
      </Card>

      {multi && (
        <Card>
          <SectionTitle sub={`${multi.length} certificate(s) for tax year ${taxYear}`} right={<div style={{ display: "flex", gap: 8 }}>{multi.length > 0 && <Button onClick={() => printIt(multi)}>Print all</Button>}{canEdit && multi.length > 0 && <Button variant="secondary" onClick={saveAll}>Save all</Button>}</div>}>Tax certificates</SectionTitle>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr><th style={{ textAlign: "left" }}>Employee</th><th style={{ textAlign: "left" }}>Type</th><th style={{ textAlign: "right" }}>Taxable income (3699)</th><th style={{ textAlign: "right" }}>PAYE (4102)</th><th></th></tr></thead>
            <tbody>{multi.map(m => { const inc = m.sections.find(s => s.kind === "table")?.rows.find(r => r.code === "3699"); const tax = m.sections.filter(s => s.kind === "table").flatMap(s => s.rows).find(r => r.code === "4102");
              return <tr key={m.employeeId}><td>{empFor(m)?.full_name}</td><td>{m.certType}</td><td style={{ textAlign: "right" }}>{fmtMoney(n(inc?.amount))}</td><td style={{ textAlign: "right" }}>{fmtMoney(n(tax?.amount))}</td><td style={{ textAlign: "right" }}><Button variant="secondary" style={{ padding: "3px 12px" }} onClick={() => { setModel(m); setMulti(null); setType("irp5"); setEmployeeId(m.employeeId); setIsSaved(false); setDirty(false); }}>Open</Button></td></tr>; })}</tbody>
          </table>
        </Card>)}

      {model && (
        <Card>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12, alignItems: "center" }}>
            {canEdit && <Button variant={editing ? "primary" : "secondary"} onClick={() => setEditing(!editing)}>{editing ? "Finish editing" : "Edit"}</Button>}
            {canEdit && <Button data-testid="doc-save" onClick={saveClick}>{dirty ? "Save changes" : isSaved ? "Saved ✓" : "Save"}</Button>}
            <Button variant="secondary" onClick={() => printIt([model])}>Print / Save as PDF</Button>
            <Button variant="secondary" onClick={() => sendIt(model)}>E-mail</Button>
            <Button variant="secondary" onClick={() => csv(model)}>Export CSV</Button>
            {canEdit && <Button variant="secondary" onClick={() => generate(true)}>Refresh from payroll</Button>}
            {isSaved && <span style={{ fontSize: 12, color: COLORS.green }}>Saved version</span>}
          </div>
          {model.wide && <div style={{ fontSize: 11, color: COLORS.textMute, marginBottom: 6 }}>Wide report – for best printing choose "Landscape" in the print dialog.</div>}
          <div style={{ border: `1px solid ${COLORS.line}`, borderRadius: 10, padding: 16, background: "#fff", color: "#0f172a", overflowX: "auto" }} className="pay-doc-screen">
            <PayDocView model={model} editing={editing} onChange={m => { setModel(m); setDirty(true); }} />
          </div>
        </Card>)}

      <Card>
        <SectionTitle sub="Documents you have saved or edited. They are kept until you delete them.">Saved documents</SectionTitle>
        <input type="search" placeholder="Search saved documents…" style={{ ...inputStyle, width: 260, marginBottom: 10 }} value={q} onChange={e => setQ(e.target.value)} />
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr><th style={{ textAlign: "left" }}>Document</th><th style={{ textAlign: "left" }}>Last saved</th><th></th></tr></thead>
          <tbody>
            {saved.filter(d => (d.title || "").toLowerCase().includes(q.toLowerCase())).map(d => (
              <tr key={d.id}><td>{d.title}{d.employee_id && employees.find(e => e.id === d.employee_id) ? " – " + employees.find(e => e.id === d.employee_id).full_name : ""}</td><td>{new Date(d.updated_at).toLocaleString()}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}><Button variant="secondary" style={{ padding: "3px 12px", marginRight: 6 }} onClick={() => { setModel(d.data); setMulti(null); setIsSaved(true); setDirty(false); setEditing(false); }}>Open</Button>{canEdit && <Button variant="danger" style={{ padding: "3px 12px" }} onClick={() => del(d)}>✕</Button>}</td></tr>))}
            {!saved.length && <tr><td colSpan={3} style={{ color: COLORS.textMute, padding: 8 }}>Nothing saved yet.</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
function taxYearPeriodsHas(period, ty) { return taxYearOf(period) === ty; }
