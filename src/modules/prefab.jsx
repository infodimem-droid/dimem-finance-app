import React, { useState, useEffect, useMemo, useRef } from "react";
import { supabase } from "../supabaseClient";
import { FilterBar, EMPTY_FILTER, applyFilter, COLORS, Card, SectionTitle, StatBlock, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, fmtQty, todayISO, downloadCSV } from "../ui.jsx";
import { EST_STATUSES } from "./steelCalc.js";
import { searchMaterials } from "./steelCalc.js";
import { LIB } from "../data/prefabLibrary.js";
import { EL_LIB, HVAC_LIB } from "../data/tradeLibraries.js";
import BoqImportButton from "./boqImport.jsx";
import {
  PRESETS, PF_UNITS, PF_CURS, PF_LEVELS, DEFAULT_RATES, pfUnitLabel, emptyData, makeUnit, libToSection, blankSection, blankLine, steelToLine,
  calcPrefab, lineTotal, secTotal, convert, nextPrefabNumber, fmtCur, pid,
} from "./prefabCalc.js";

export const TRADES = {
  prefab: { prefix: "PF", sid: 1, label: "Prefab", bill: false },
  construction: { prefix: "CN", sid: 2, label: "Construction (brickwork)", bill: true },
  electrical: { prefix: "EL", sid: 3, label: "Electrical", bill: true },
  mechanical: { prefix: "ME", sid: 4, label: "Mechanical", bill: true },
  hvac: { prefix: "AC", sid: 5, label: "Air con & Refrigeration", bill: true },
};
const numStyle = { ...inputStyle, width: 90, textAlign: "right", padding: "5px 6px" };
const txtStyle = { ...inputStyle, minWidth: 220, padding: "5px 6px" };
const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
const STATUS_COLOR = { Draft: COLORS.textMute, Sent: COLORS.brass, Approved: COLORS.green, Completed: COLORS.ink };

export const defaultLibrary = (trade = "prefab") => trade === "electrical" ? JSON.parse(JSON.stringify(EL_LIB)) : trade === "hvac" ? JSON.parse(JSON.stringify(HVAC_LIB))
  : Object.entries(LIB).map(([key, v]) => ({ key, name_en: v.en, name_fr: v.fr, items: v.it.map(a => [...a]) }));

function fromDb(r) {
  const d = { ...emptyData(), ...(r.data || {}) };
  d.rates = { ...DEFAULT_RATES, ...(d.rates || {}) };
  d.units = Array.isArray(d.units) ? d.units : [];
  return { id: r.id, trade: r.trade || "prefab", number: r.number || "", name: r.name || "", client: r.client_name || "", caddr: r.client_address || "", clientId: r.client_id || null, date: r.est_date, rev: r.rev || 0, status: r.status || "Draft", scope: r.scope || "", d, projectId: r.project_id, quoteRef: r.quote_ref };
}
function toDb(e) {
  return { trade: e.trade || "prefab", number: e.number, name: e.name, client_name: e.client, client_address: e.caddr, client_id: e.clientId || null, est_date: e.date || todayISO(), rev: Number(e.rev) || 0, status: e.status, scope: e.scope, data: e.d, project_id: e.projectId || null, quote_ref: e.quoteRef || null, updated_at: new Date().toISOString() };
}
function F({ label, children, style }) { return <div style={{ minWidth: 150, flex: "1 1 150px", ...style }}><Label>{label}</Label>{children}</div>; }
const tabBtn = (on, disabled) => ({ border: `1px solid ${on ? COLORS.brass : COLORS.line}`, background: on ? COLORS.brass : "transparent", color: on ? COLORS.onAccent : disabled ? COLORS.textMute : COLORS.ink, borderRadius: 18, padding: "6px 16px", fontSize: 13, fontWeight: 600, cursor: disabled ? "default" : "pointer" });

export default function PrefabModule({ trade = "prefab", vatRegistered, vatRate, onPrint, onCreateQuote, projects, clients = [], reloadProjects, canEdit = true }) {
  const [estimates, setEstimates] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [settings, setSettings] = useState(null);
  const TR = TRADES[trade] || TRADES.prefab;
  const [library, setLibrary] = useState(defaultLibrary(trade));
  const [curId, setCurId] = useState(null);
  const [view, setView] = useState("list");
  const [saveState, setSaveState] = useState("saved");
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const dirty = useRef(false);
  const effVat = vatRegistered ? vatRate : 0;
  const cur = estimates.find(e => e.id === curId) || null;

  async function loadAll() {
    const er = await supabase.from("prefab_estimates").select("*").eq("trade", trade).order("created_at", { ascending: false });
    if (er.error) setMsg("Could not load prefab estimates: " + er.error.message + " — have the Phase 13 and 14 SQL files been run?");
    else setEstimates(er.data.map(fromDb));
    const sr = await supabase.from("prefab_settings").select("*").eq("id", TR.sid).maybeSingle();
    if (sr.data) { setSettings(sr.data); if (Array.isArray(sr.data.library) && sr.data.library.length) setLibrary(sr.data.library); }
    let all = [], from = 0;
    for (;;) {
      const { data, error } = await supabase.from("steel_materials").select("*").order("category").order("name").range(from, from + 999);
      if (error || !data) break;
      all = all.concat(data);
      if (data.length < 1000) break;
      from += 1000;
    }
    setMaterials(all);
    setLoading(false);
  }
  useEffect(() => { loadAll(); }, []);

  useEffect(() => {
    if (!dirty.current || !cur) return;
    setSaveState("saving");
    const t = setTimeout(async () => {
      const { error } = await supabase.from("prefab_estimates").update(toDb(cur)).eq("id", cur.id);
      dirty.current = false;
      setSaveState(error ? "error" : "saved");
      if (error) setMsg("Save failed: " + error.message);
    }, 700);
    return () => clearTimeout(t);
  }, [estimates, curId]);

  function edit(fn) {
    if (!canEdit) return;
    dirty.current = true;
    setEstimates(list => list.map(e => { if (e.id !== curId) return e; const c = JSON.parse(JSON.stringify(e)); fn(c); return c; }));
  }

  async function createEstimate() {
    const d = emptyData();
    const row = { number: nextPrefabNumber(estimates, TR.prefix), name: `New ${TR.label.toLowerCase()} estimate`, est_date: todayISO(), data: d, trade };
    const { data, error } = await supabase.from("prefab_estimates").insert(row).select().single();
    if (error) { setMsg("Could not create estimate: " + error.message + " — have the Phase 13 and 14 SQL files been run?"); return; }
    setEstimates(l => [fromDb(data), ...l]); setCurId(data.id); setView("edit");
  }
  async function importNew(secs, fname) {
    const title = (fname || "Imported BOQ").replace(/\.\w+$/, "");
    const d = emptyData();
    d.units.push({ id: pid(), name: title, level: "", qty: 1, secs: secs.map(sc => ({ id: pid(), key: "", name: sc.name, cur: "ZAR", open: false, items: sc.items.map(i => ({ id: pid(), q: i.qty, u: i.unit, desc: i.desc, p: i.rate, on: true, o: false, n: false })) })) });
    const row = { number: nextPrefabNumber(estimates, TR.prefix), name: title, est_date: todayISO(), data: d, trade };
    const { data, error } = await supabase.from("prefab_estimates").insert(row).select().single();
    if (error) { setMsg("Could not import: " + error.message); return; }
    setEstimates(l => [fromDb(data), ...l]); setCurId(data.id); setView("edit");
    setMsg(`Tender list imported: ${secs.reduce((a, x) => a + x.items.length, 0)} items in ${secs.length} sections. Now enter your rates (prices) in each section.`);
  }
  async function newRevision(e) {
    const row = { ...toDb(e), rev: e.rev + 1, status: "Draft", quote_ref: null };
    const { data, error } = await supabase.from("prefab_estimates").insert(row).select().single();
    if (error) { setMsg("Could not create revision: " + error.message); return; }
    setEstimates(l => [fromDb(data), ...l]); setCurId(data.id); setView("edit");
  }
  async function deleteEstimate(e) {
    if (!window.confirm(`Delete prefab estimate ${e.number} – ${e.name}?`)) return;
    const { error } = await supabase.from("prefab_estimates").delete().eq("id", e.id);
    if (error) { setMsg("Delete failed: " + error.message); return; }
    setEstimates(l => l.filter(x => x.id !== e.id)); if (curId === e.id) { setCurId(null); setView("list"); }
  }
  async function setStatusDirect(e, status) {
    setEstimates(l => l.map(x => (x.id === e.id ? { ...x, status } : x)));
    await supabase.from("prefab_estimates").update({ status, updated_at: new Date().toISOString() }).eq("id", e.id);
  }

  // Estimate -> real quotation in the Quotes tab (normal SQ numbering), same principle as the steel estimator.
  async function makeQuote(est) {
    const C = calcPrefab(est.d, 0);
    const items = [];
    est.d.units.forEach((u, ui) => {
      const q = Number(u.qty) || 1;
      items.push({ type: "section", description: u.name + (PF_LEVELS[u.level] && u.level ? ` – ${PF_LEVELS[u.level]}` : "") });
      u.secs.forEach((s, si) => {
        const price = r2(C.units[ui].secs[si].zar * C.factor);
        if (price > 0) items.push({ type: "item", description: s.name, quantity: q, unit: q === 1 ? "Sum" : "Unit", unitPrice: price });
      });
    });
    if (!items.some(i => i.type === "item")) { setMsg("Add some priced items before creating a quotation."); return; }
    if (est.quoteRef && !window.confirm(`A quotation (${est.quoteRef}) was already made from this estimate. Create a NEW quotation anyway? (Use this after a revision.)`)) return;
    const amount = r2(items.reduce((a, i) => a + (i.type === "item" ? i.quantity * i.unitPrice : 0), 0));
    const ref = await onCreateQuote({ client: est.client || "Client", project: est.name, items, amount, scope: est.scope, clientAddress: est.caddr, validDays: settings?.valid_days || 30, estimateId: null, projectId: est.projectId || null });
    if (!ref) { setMsg("Could not create the quotation. Please try again."); return; }
    const status = est.status === "Draft" ? "Sent" : est.status;
    setEstimates(l => l.map(x => (x.id === est.id ? { ...x, quoteRef: ref, status } : x)));
    await supabase.from("prefab_estimates").update({ quote_ref: ref, status, updated_at: new Date().toISOString() }).eq("id", est.id);
    await supabase.from("quotes").update({ prefab_estimate_id: est.id }).eq("reference", ref);
    setMsg(`Quotation ${ref} was created. Open the Quotes tab to review, edit, print or send it.`);
  }
  async function makeProject(est) {
    if (est.projectId) { setMsg("This estimate already has a project. Open it in the Projects tab."); return; }
    if (!est.clientId && !window.confirm("This estimate's client is not in your client list. Create the project anyway?")) return;
    const C = calcPrefab(est.d, 0);
    const row = { code: "P-" + String(est.number || "").replace(/^PF/, "PF"), name: est.name, client_name: est.client || "", client_id: est.clientId || null, status: "Planned", start_date: todayISO(), end_date: null, budget: r2(C.net), notes: est.scope || "", prefab_estimate_id: est.id, estimate_number: est.number };
    const { data, error } = await supabase.from("projects").insert(row).select().single();
    if (error) { setMsg("Could not create the project: " + error.message + " — have the Phase 13 and 14 SQL files been run?"); return; }
    await supabase.from("prefab_estimates").update({ project_id: data.id }).eq("id", est.id);
    if (est.quoteRef) await supabase.from("quotes").update({ project_id: data.id }).eq("reference", est.quoteRef);
    setEstimates(l => l.map(x => (x.id === est.id ? { ...x, projectId: data.id } : x)));
    if (reloadProjects) reloadProjects();
    setMsg(`Project ${row.code} was created from this estimate.`);
  }
  async function saveLibrary(lib) {
    setLibrary(lib);
    const { error } = await supabase.from("prefab_settings").upsert({ id: TR.sid, library: lib, valid_days: settings?.valid_days || 30, updated_at: new Date().toISOString() });
    setMsg(error ? "Save failed: " + error.message : "Price list saved. New sections you add will use these prices.");
  }

  if (loading) return <Card>Loading estimator…</Card>;
  const tabs = [["list", "Estimates"], ["edit", "Costing"], ["breakdown", "Breakdown"], ["prices", "Price list"]];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {tabs.map(([k, l]) => { const needs = ["edit", "breakdown"].includes(k) && !cur; return <button key={k} disabled={needs} onClick={() => setView(k)} className="ledger-btn" style={tabBtn(view === k, needs)}>{l}</button>; })}
        {cur && view !== "list" && view !== "prices" && <span style={{ fontSize: 12, color: saveState === "error" ? COLORS.rust : COLORS.textMute, marginLeft: 8 }}>{cur.number} · {saveState === "saving" ? "Saving…" : saveState === "error" ? "Not saved!" : "Saved"}</span>}
      </div>
      {msg && <Card><div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13 }}><span>{msg}</span><a href="#x" onClick={e => { e.preventDefault(); setMsg(null); }} style={{ color: COLORS.brass }}>Close</a></div></Card>}
      {view === "list" && <PfList TR={TR} onImportNew={importNew} estimates={estimates} effVat={effVat} onNew={createEstimate} onOpen={e => { setCurId(e.id); setView("edit"); }} onRev={newRevision} onDelete={deleteEstimate} onStatus={setStatusDirect} onQuote={makeQuote} onProject={makeProject} projects={projects} canEdit={canEdit} />}
      {view === "edit" && cur && <PfEditor TR={TR} est={cur} edit={edit} effVat={effVat} library={library} materials={materials} clients={clients} projects={projects} canEdit={canEdit} onQuote={() => makeQuote(cur)} onProject={() => makeProject(cur)} onPrint={() => onPrint({ type: "prefabBreakdown", payload: { est: cur, vatRate: effVat } })} />}
      {view === "breakdown" && cur && <Card><SectionTitle sub="Internal – shows every price. Do not send to the customer.">Estimate breakdown</SectionTitle><div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}><Button onClick={() => onPrint({ type: "prefabBreakdown", payload: { est: cur, vatRate: effVat } })}>Print / Save as PDF</Button><Button variant="secondary" onClick={() => exportCsv(cur)}>Export CSV (Excel)</Button></div><PrefabBreakdownDoc est={cur} vatRate={effVat} /></Card>}
      {view === "prices" && <PfLibraryEditor TR={TR} library={library} onSave={saveLibrary} canEdit={canEdit} />}
    </div>
  );
}

function exportCsv(est) {
  const rows = [["Unit", "Section", "Item", "Qty", "Unit", "Price", "Currency", "Total"]];
  est.d.units.forEach(u => u.secs.forEach(s => s.items.forEach(i => rows.push([u.name, s.name, i.desc, i.q, i.u, i.p, s.cur, lineTotal(i).toFixed(2)]))));
  downloadCSV(`${est.number} estimate.csv`, rows);
}

function PfList({ TR, onImportNew, estimates, effVat, onNew, onOpen, onRev, onDelete, onStatus, onQuote, onProject, projects, canEdit }) {
  const [flt, setFlt] = useState(EMPTY_FILTER);
  const rows = applyFilter(estimates, flt, "date", "client", ["client", "name", "number", "quoteRef"]).map(e => ({ e, t: calcPrefab(e.d, effVat) }));
  const sum = st => rows.filter(r => st.includes(r.e.status)).reduce((s, r) => s + r.t.final, 0);
  return (
    <>
      <Card><div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
        <StatBlock label={`${TR.label} estimates`} value={String(estimates.length)} />
        <StatBlock label="Approved / completed" value={fmtMoney(sum(["Approved", "Completed"]))} color={COLORS.green} />
        <StatBlock label="Pending (draft + sent)" value={fmtMoney(sum(["Draft", "Sent"]))} color={COLORS.brass} />
      </div></Card>
      <Card>
        <SectionTitle sub="Estimates are private worksheets. Use “Create quotation” to produce the real quotation in the Quotes tab." right={canEdit && <Button onClick={onNew}>+ New {TR.label.toLowerCase()} estimate</Button>}>{TR.label} estimates</SectionTitle>
        {canEdit && <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", margin: "4px 0 12px", padding: 10, border: `1px dashed ${COLORS.brass}`, borderRadius: 10 }}><span style={{ fontSize: 13 }}><b>Received a tender list / BOQ?</b> Import the Excel or CSV file and it becomes a new estimate – then just add your rates.</span><BoqImportButton label="Import tender list / BOQ" onImport={onImportNew} /></div>}
        <FilterBar f={flt} setF={setFlt} names={estimates.map(e => e.client)} total={estimates.length} shown={rows.length} textPlaceholder="Search client, project or number…" />
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><Th>No.</Th><Th>Project</Th><Th>Client</Th><Th right>Rev</Th><Th>Status</Th><Th right>Total</Th><Th>Quotation</Th><Th>Project</Th><Th></Th></tr></thead>
          <tbody>
            {rows.map(({ e, t }) => (
              <tr key={e.id}>
                <Td><span className="ledger-mono">{e.number}</span></Td>
                <Td><a href="#open" onClick={ev => { ev.preventDefault(); onOpen(e); }} style={{ color: COLORS.brass, fontWeight: 600 }}>{e.name}</a></Td>
                <Td>{e.client}</Td><Td right>{e.rev}</Td>
                <Td>{canEdit ? <select value={e.status} onChange={ev => onStatus(e, ev.target.value)} style={{ ...inputStyle, width: 110, padding: "4px 6px" }}>{EST_STATUSES.map(s => <option key={s}>{s}</option>)}</select> : <Badge color={STATUS_COLOR[e.status]}>{e.status}</Badge>}</Td>
                <Td right>{fmtMoney(t.final)}</Td>
                <Td>{e.quoteRef ? <Badge color={COLORS.green}>{e.quoteRef}</Badge> : <span style={{ color: COLORS.textMute, fontSize: 12 }}>—</span>}</Td>
                <Td>{e.projectId ? <Badge color={COLORS.green}>{(projects || []).find(p => p.id === e.projectId)?.code || "Project"}</Badge> : canEdit ? <Button variant="secondary" style={{ padding: "3px 10px" }} onClick={() => onProject(e)}>Create project</Button> : "—"}</Td>
                <Td style={{ whiteSpace: "nowrap" }}>
                  {canEdit && <Button variant="secondary" style={{ padding: "4px 10px", marginRight: 6 }} onClick={() => onQuote(e)}>Create quotation</Button>}
                  {canEdit && <Button variant="secondary" style={{ padding: "4px 10px", marginRight: 6 }} onClick={() => onRev(e)}>New revision</Button>}
                  {canEdit && <Button variant="danger" style={{ padding: "4px 10px" }} onClick={() => onDelete(e)}>Delete</Button>}
                </Td>
              </tr>
            ))}
            {!rows.length && <tr><Td><span style={{ color: COLORS.textMute }}>No estimates yet. Click “New estimate”.</span></Td></tr>}
          </tbody>
        </table></div>
      </Card>
    </>
  );
}

function PfEditor({ TR, est, edit, effVat, library, materials, clients, projects, canEdit, onQuote, onProject, onPrint }) {
  const d = est.d;
  const C = useMemo(() => calcPrefab(d, effVat), [d, effVat]);
  const [preset, setPreset] = useState("classroom");
  const importBoq = (secs, fname) => edit(e => { e.d.units.push({ id: pid(), name: (fname || "Imported BOQ").replace(/\.\w+$/, ""), level: "", qty: 1, secs: secs.map(sc => ({ id: pid(), key: "", name: sc.name, cur: "ZAR", open: false, items: sc.items.map(i => ({ id: pid(), q: i.qty, u: i.unit, desc: i.desc, p: i.rate, on: true, o: false, n: false })) })) }); });
  const [sizeIdx, setSizeIdx] = useState(0);
  const pr = PRESETS.find(p => p.id === preset);
  const setEst = (f, v) => edit(e => { e[f] = v; });
  const setD = (f, v) => edit(e => { e.d[f] = v; });
  const addUnit = () => edit(e => {
    const scale = pr.sizes ? pr.sizes[sizeIdx]?.[1] || 1 : 1;
    const nm = (e.d.lang === "fr" ? pr.fr : pr.en) + (pr.sizes ? " – " + pr.sizes[sizeIdx][0] : "");
    e.d.units.push(makeUnit(preset, scale, "", 1, nm, e.d.lang, library, "ZAR"));
  });
  const T = C;
  const row = (label, v, bold) => <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderBottom: `1px dashed ${COLORS.line}`, fontWeight: bold ? 700 : 400 }}><span>{label}</span><span className="ledger-mono">{v}</span></div>;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 16 }} className="pf-grid">
      <style>{`@media (min-width: 1000px) { .pf-grid { grid-template-columns: minmax(0,1fr) 320px !important; align-items: start; } .pf-sum { position: sticky; top: 12px; } }`}</style>
      <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
        <Card>
          <SectionTitle>Project</SectionTitle>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            <F label="Project name"><input style={inputStyle} disabled={!canEdit} value={est.name} onChange={e => setEst("name", e.target.value)} /></F>
            <F label="Client (choose from your clients)"><input list="pf-clients" placeholder="Start typing to search…" style={inputStyle} disabled={!canEdit} value={est.client} onChange={e => { const v = e.target.value; const c = clients.find(x => x.name === v); edit(x => { x.client = v; x.clientId = c ? c.id : null; if (c && !x.caddr) x.caddr = c.address || ""; }); }} />
              <datalist id="pf-clients">{clients.map(c => <option key={c.id} value={c.name} />)}</datalist>
              {est.client && !est.clientId && <div style={{ fontSize: 11, color: COLORS.rust, marginTop: 3 }}>Not in your client list – pick a client from the list (add new ones in the Clients tab).</div>}</F>
            <F label="Estimate no."><input style={inputStyle} disabled={!canEdit} value={est.number} onChange={e => setEst("number", e.target.value)} /></F>
            <F label="Date"><input type="date" style={inputStyle} disabled={!canEdit} value={est.date || ""} onChange={e => setEst("date", e.target.value)} /></F>
            <F label="Revision"><input type="number" style={inputStyle} disabled={!canEdit} value={est.rev} onChange={e => setEst("rev", e.target.value)} /></F>
            <F label="Status"><select style={inputStyle} disabled={!canEdit} value={est.status} onChange={e => setEst("status", e.target.value)}>{EST_STATUSES.map(s => <option key={s}>{s}</option>)}</select></F>
            <F label="Markup %"><input type="number" step="any" style={inputStyle} disabled={!canEdit} value={d.markup} onChange={e => setD("markup", e.target.value === "" ? "" : parseFloat(e.target.value))} /></F>
            <F label="Discount %"><input type="number" step="any" style={inputStyle} disabled={!canEdit} value={d.discount} onChange={e => setD("discount", e.target.value === "" ? "" : parseFloat(e.target.value))} /></F>
            <F label="New items language"><select style={inputStyle} disabled={!canEdit} value={d.lang} onChange={e => setD("lang", e.target.value)}><option value="en">English</option><option value="fr">Français</option></select></F>
          </div>
          <div style={{ height: 12 }} /><Label>Exchange rates (per 1 USD) – used only for sections priced in another currency</Label>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {Object.keys(PF_CURS).map(c => <F key={c} label={c} style={{ flex: "0 0 110px", minWidth: 100 }}><input type="number" step="any" style={inputStyle} disabled={!canEdit || c === "USD"} value={d.rates[c]} onChange={e => edit(x => { x.d.rates[c] = e.target.value === "" ? "" : parseFloat(e.target.value); })} /></F>)}
            <F label="Also show total in" style={{ flex: "0 0 140px" }}><select style={inputStyle} value={d.altCur} onChange={e => setD("altCur", e.target.value)}>{Object.keys(PF_CURS).filter(c => c !== "ZAR").map(c => <option key={c}>{c}</option>)}</select></F>
          </div>
          <div style={{ height: 12 }} /><Label>Scope of work (shown on quotation)</Label>
          <textarea disabled={!canEdit} style={{ ...inputStyle, minHeight: 70 }} value={est.scope} onChange={e => setEst("scope", e.target.value)} />
          <div style={{ height: 10 }} /><Label>Client address</Label>
          <textarea disabled={!canEdit} style={{ ...inputStyle, minHeight: 50 }} value={est.caddr} onChange={e => setEst("caddr", e.target.value)} />
        </Card>

        <Card>
          {TR.bill ? (<>
            <SectionTitle sub="Build the estimate bill by bill (e.g. Bill 1 – Preliminaries, Bill 2 – Brickwork), type your own lines, or import the tender list / BOQ you received.">Add bills of quantities</SectionTitle>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
              {canEdit && <Button onClick={() => edit(e => { e.d.units.push({ id: pid(), name: "Bill " + (e.d.units.length + 1), level: "", qty: 1, secs: [blankSection("Section 1", "ZAR")] }); })}>+ Add blank bill</Button>}
              {canEdit && <BoqImportButton onImport={importBoq} />}
            </div>
          </>) : (<>
            <SectionTitle sub="Each unit is a building (classroom, house, toilet block…). Pick a type, then edit every quantity and price. You can also import a tender list / BOQ.">Add a unit</SectionTitle>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
              <F label="Unit type"><select style={inputStyle} value={preset} onChange={e => { setPreset(e.target.value); setSizeIdx(0); }}>{PRESETS.map(p => <option key={p.id} value={p.id}>{d.lang === "fr" ? p.fr : p.en}</option>)}</select></F>
              {pr.sizes && <F label="Size" style={{ flex: "0 0 140px" }}><select style={inputStyle} value={sizeIdx} onChange={e => setSizeIdx(+e.target.value)}>{pr.sizes.map((s, i) => <option key={i} value={i}>{s[0]}</option>)}</select></F>}
              {canEdit && <Button onClick={addUnit}>+ Add unit</Button>}
              {canEdit && <BoqImportButton onImport={importBoq} />}
            </div>
          </>)}
        </Card>

        {d.units.map((u, ui) => <PfUnit TR={TR} key={u.id} u={u} ui={ui} uc={C.units[ui]} d={d} edit={edit} library={library} materials={materials} canEdit={canEdit} />)}
        {!d.units.length && <Card><span style={{ color: COLORS.textMute }}>Nothing added yet – use the buttons above.</span></Card>}
      </div>

      <div className="pf-sum"><Card>
        <SectionTitle>Whole project</SectionTitle>
        {d.units.map((u, i) => <div key={u.id}>{row(`${u.name}${Number(u.qty) > 1 ? ` ×${u.qty}` : ""}`, fmtMoney(C.units[i].all))}</div>)}
        {row("Subtotal", fmtMoney(T.sub), true)}
        {T.mk !== 0 && row(`Markup (${d.markup}%)`, fmtMoney(T.mk))}
        {T.dc !== 0 && row(`Discount (${d.discount}%)`, "− " + fmtMoney(T.dc))}
        {row("Total excl. VAT", fmtMoney(T.net), true)}
        {effVat > 0 && row(`VAT (${effVat}%)`, fmtMoney(T.vat))}
        <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 8, fontWeight: 700 }}><span>{effVat > 0 ? "Final price" : "Total"}</span><span className="ledger-mono" style={{ fontSize: 20, color: COLORS.brass }}>{fmtMoney(T.final)}</span></div>
        <div style={{ fontSize: 12, color: COLORS.textMute, marginTop: 4, textAlign: "right" }}>≈ {fmtCur(convert(T.final, "ZAR", d.altCur, d.rates), d.altCur)}</div>
        {T.kg > 0 && <div style={{ fontSize: 12, color: COLORS.textMute, marginTop: 4 }}>Steel from price list: {fmtQty(T.kg)} kg</div>}
        <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 8 }}>
          {canEdit && <Button onClick={onQuote} style={{ width: "100%" }}>Create quotation →</Button>}
          {canEdit && !est.projectId && <Button variant="secondary" onClick={onProject} style={{ width: "100%" }}>Create project →</Button>}
          {est.quoteRef && <div style={{ fontSize: 12 }}>Quotation: <Badge color={COLORS.green}>{est.quoteRef}</Badge></div>}
          {est.projectId && <div style={{ fontSize: 12 }}>Project: <Badge color={COLORS.green}>{(projects || []).find(p => p.id === est.projectId)?.code || "created"}</Badge></div>}
          <Button variant="secondary" onClick={onPrint} style={{ width: "100%" }}>Print breakdown</Button>
        </div>
      </Card></div>
    </div>
  );
}

function PfUnit({ TR, u, ui, uc, d, edit, library, materials, canEdit }) {
  const [libKey, setLibKey] = useState("");
  const setU = fn => edit(e => fn(e.d.units[ui]));
  return (
    <Card>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <F label={`${TR.bill ? "Bill" : "Unit"} ${ui + 1} name`}><input style={inputStyle} disabled={!canEdit} value={u.name} onChange={e => setU(x => { x.name = e.target.value; })} /></F>
        <F label="Level" style={{ flex: "0 0 150px" }}><select style={inputStyle} disabled={!canEdit} value={u.level || ""} onChange={e => setU(x => { x.level = e.target.value; })}>{Object.entries(PF_LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></F>
        <F label="Identical units" style={{ flex: "0 0 110px", minWidth: 90 }}><input type="number" min="1" style={inputStyle} disabled={!canEdit} value={u.qty} onChange={e => setU(x => { x.qty = e.target.value === "" ? "" : parseInt(e.target.value, 10); })} /></F>
        <div style={{ paddingBottom: 8, fontWeight: 700 }} className="ledger-mono">{fmtMoney(uc.one)} each{Number(u.qty) > 1 && <> · {fmtMoney(uc.all)} total</>}</div>
        {canEdit && <Button variant="secondary" onClick={() => edit(e => { const c = JSON.parse(JSON.stringify(e.d.units[ui])); c.id = pid(); c.name += " (copy)"; c.secs.forEach(s => { s.id = pid(); s.items.forEach(i => { i.id = pid(); }); }); e.d.units.splice(ui + 1, 0, c); })}>Duplicate</Button>}
        {canEdit && <Button variant="danger" onClick={() => { if (window.confirm(`Delete "${u.name}"?`)) edit(e => { e.d.units.splice(ui, 1); }); }}>Delete</Button>}
      </div>
      <div style={{ height: 12 }} />
      {u.secs.map((s, si) => <PfSection key={s.id} s={s} si={si} ui={ui} zar={uc.secs[si].zar} edit={edit} materials={materials} rates={d.rates} canEdit={canEdit} />)}
      {canEdit && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 8 }}>
          {library.length > 0 && <><select style={{ ...inputStyle, width: 280 }} value={libKey} onChange={e => setLibKey(e.target.value)}>
            <option value="">Add a section from the price list…</option>
            {library.map(l => <option key={l.key} value={l.key}>{d.lang === "fr" ? l.name_fr : l.name_en}</option>)}
          </select>
          <Button variant="secondary" disabled={!libKey} onClick={() => { const l = library.find(x => x.key === libKey); if (l) edit(e => { e.d.units[ui].secs.push(libToSection(l, e.d.lang, 1, "ZAR")); }); setLibKey(""); }}>+ Add section</Button></>}
          <Button variant="secondary" onClick={() => edit(e => { e.d.units[ui].secs.push(blankSection("New section", "ZAR")); })}>+ Blank section</Button>
        </div>
      )}
    </Card>
  );
}

function PfSection({ s, si, ui, zar, edit, materials, rates, canEdit }) {
  const [q, setQ] = useState(""), [cat, setCat] = useState(""), [pick, setPick] = useState(false);
  const setS = fn => edit(e => fn(e.d.units[ui].secs[si]));
  const categories = useMemo(() => [...new Set(materials.map(m => m.category))].sort(), [materials]);
  const results = useMemo(() => (pick && (q || cat) ? searchMaterials(materials, q, cat) : []), [materials, q, cat, pick]);
  const setIt = (i, f, v) => setS(x => { x.items[i][f] = v; });
  const num = (i, f, st) => <input type="number" step="any" disabled={!canEdit} value={s.items[i][f] ?? ""} onChange={e => setIt(i, f, e.target.value === "" ? "" : parseFloat(e.target.value))} style={st || numStyle} />;
  return (
    <div style={{ border: `1px solid ${COLORS.line}`, borderRadius: 10, marginBottom: 10, overflow: "hidden" }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "8px 10px", background: COLORS.field }}>
        <button onClick={() => setS(x => { x.open = !x.open; })} style={{ border: 0, background: "none", cursor: "pointer", fontSize: 14, color: COLORS.ink }}>{s.open ? "▼" : "▶"}</button>
        <input style={{ ...inputStyle, flex: "1 1 220px", fontWeight: 600 }} disabled={!canEdit} value={s.name} onChange={e => setS(x => { x.name = e.target.value; })} />
        <select style={{ ...inputStyle, width: 90 }} disabled={!canEdit} value={s.cur} onChange={e => setS(x => { x.cur = e.target.value; })} title="Currency of the prices in this section">{Object.keys(PF_CURS).map(c => <option key={c}>{c}</option>)}</select>
        <span className="ledger-mono" style={{ fontWeight: 700 }}>{fmtCur(secTotal(s), s.cur)}{s.cur !== "ZAR" && <span style={{ color: COLORS.textMute, fontWeight: 400 }}> = {fmtMoney(zar)}</span>}</span>
        {canEdit && <button onClick={() => { if (window.confirm(`Delete section "${s.name}"?`)) edit(e => { e.d.units[ui].secs.splice(si, 1); }); }} title="Delete section" style={{ border: 0, background: "none", cursor: "pointer", color: COLORS.rust, fontSize: 16 }}>✕</button>}
      </div>
      {s.open && (
        <div style={{ padding: 10 }}>
          <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><Th>On</Th><Th>Description</Th><Th right>Qty</Th><Th>Unit</Th><Th right>Price ({s.cur})</Th><Th right>Total</Th><Th></Th></tr></thead>
            <tbody>
              {s.items.map((it, i) => (
                <tr key={it.id || i} style={{ opacity: it.on ? 1 : 0.5 }}>
                  <Td><input type="checkbox" disabled={!canEdit} checked={!!it.on} onChange={e => setIt(i, "on", e.target.checked)} title="Include in the total" /></Td>
                  <Td>
                    <input style={txtStyle} disabled={!canEdit} value={it.desc} onChange={e => setIt(i, "desc", e.target.value)} />
                    <div style={{ fontSize: 11, color: COLORS.textMute }}>
                      {it.o && <span style={{ marginRight: 8 }}>Optional</span>}{it.n && <span style={{ marginRight: 8 }}>Indicative price</span>}
                      {it.st && <span>Steel list · {it.st.kind === "m" ? <>length each (m) <input type="number" step="any" disabled={!canEdit} value={it.st.len} onChange={e => setS(x => { x.items[i].st.len = parseFloat(e.target.value) || 0; })} style={{ ...numStyle, width: 60, padding: "1px 4px" }} /> · {fmtQty(it.st.mass, 3)} kg/m · price per kg</> : it.st.kind === "ea" ? `${fmtQty(it.st.mass, 3)} kg each · price per kg` : "price each"}</span>}
                    </div>
                  </Td>
                  <Td right>{num(i, "q", { ...numStyle, width: 70 })}</Td>
                  <Td>{it.st ? <span style={{ fontSize: 12 }}>{it.st.kind === "m" ? "length" : "pcs"}</span> : <select disabled={!canEdit} style={{ ...inputStyle, width: 80, padding: "5px 4px" }} value={it.u} onChange={e => setIt(i, "u", e.target.value)}>{PF_UNITS.map(x => <option key={x} value={x}>{pfUnitLabel(x)}</option>)}</select>}</Td>
                  <Td right>{num(i, "p")}</Td>
                  <Td right>{fmtCur(lineTotal(it), s.cur)}</Td>
                  <Td>{canEdit && <button onClick={() => setS(x => { x.items.splice(i, 1); })} title="Remove" style={{ border: 0, background: "none", cursor: "pointer", color: COLORS.rust, fontSize: 16 }}>✕</button>}</Td>
                </tr>
              ))}
              {!s.items.length && <tr><Td><span style={{ color: COLORS.textMute }}>No items.</span></Td></tr>}
            </tbody>
          </table></div>
          {canEdit && (
            <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
              <Button variant="secondary" onClick={() => setS(x => { x.items.push(blankLine()); })}>+ Add line</Button>
              <Button variant="secondary" onClick={() => setPick(p => !p)}>{pick ? "Close steel list" : "+ Add from steel price list"}</Button>
            </div>
          )}
          {pick && (
            <div style={{ marginTop: 10 }}>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <F label="Search steel – e.g. 50 x 50 x 3 SHS, 76 x 38 channel, 10mm plate"><input type="search" style={inputStyle} value={q} onChange={e => setQ(e.target.value)} placeholder="Type description, size, category or code…" /></F>
                <F label="Category"><select style={inputStyle} value={cat} onChange={e => setCat(e.target.value)}><option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</select></F>
              </div>
              {!materials.length && <div style={{ fontSize: 13, marginTop: 6 }}>The steel price list is empty. Load it in the Steel Costing tab → Price list.</div>}
              {(q || cat) && (
                <div style={{ maxHeight: 240, overflow: "auto", border: `1px solid ${COLORS.line}`, borderRadius: 8, marginTop: 8 }}>
                  {results.slice(0, 60).map(m => (
                    <div key={m.id} onClick={() => setS(x => { x.items.push(steelToLine(m, x.cur, rates)); })} style={{ padding: "7px 10px", borderBottom: `1px solid ${COLORS.line}`, cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13 }}>
                      <span>{m.name}<br /><small style={{ color: COLORS.textMute }}>{m.category} {m.code}</small></span>
                      <span className="ledger-mono" style={{ textAlign: "right" }}>{m.unit === "pc" ? `R${fmtQty(m.price)} each` : `${fmtQty(m.mass, 3)} ${m.unit === "ea" ? "kg ea" : "kg/m"} · R${fmtQty(m.price)}/kg`}</span>
                    </div>
                  ))}
                  {!results.length && <div style={{ padding: 10, fontSize: 13 }}>No match</div>}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- editable default price list ----------
function PfLibraryEditor({ TR, library, onSave, canEdit }) {
  const [lib, setLib] = useState(() => JSON.parse(JSON.stringify(library)));
  const [k, setK] = useState(library[0]?.key || "");
  const [changed, setChanged] = useState(false);
  const idx = Math.max(0, lib.findIndex(l => l.key === k));
  const sec = lib[idx];
  const upd = fn => { setLib(l => { const c = JSON.parse(JSON.stringify(l)); fn(c[idx]); return c; }); setChanged(true); };
  if (!sec) return (
    <Card>
      <SectionTitle sub="Your own price list for this trade. Create sections and items here; they can then be added to any estimate. Tender lists you import are priced directly in the estimate.">Price list</SectionTitle>
      {canEdit && <Button onClick={() => { const name = window.prompt("Name of the new section:"); if (!name) return; const key = "c" + pid(); setLib([{ key, name_en: name, name_fr: name, items: [] }]); setK(key); setChanged(true); }}>+ New section</Button>}
    </Card>
  );
  const setIt = (i, f, v) => upd(s => { s.items[i][f] = v; });
  return (
    <Card>
      <SectionTitle sub="These are the standard prices (ZAR) used when you add a section to an estimate. Change them here and click Save. Existing estimates keep their own prices.">Prefab price list</SectionTitle>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <F label="Section"><select style={inputStyle} value={k} onChange={e => setK(e.target.value)}>{lib.map(l => <option key={l.key} value={l.key}>{l.name_en}</option>)}</select></F>
        <F label="English name"><input style={inputStyle} disabled={!canEdit} value={sec.name_en} onChange={e => upd(s => { s.name_en = e.target.value; })} /></F>
        <F label="French name"><input style={inputStyle} disabled={!canEdit} value={sec.name_fr} onChange={e => upd(s => { s.name_fr = e.target.value; })} /></F>
        {canEdit && <Button disabled={!changed} onClick={() => { onSave(lib); setChanged(false); }}>Save price list</Button>}
        {canEdit && <Button variant="secondary" onClick={() => { const name = window.prompt("Name of the new section:"); if (!name) return; const key = "c" + pid(); setLib(l => [...l, { key, name_en: name, name_fr: name, items: [] }]); setK(key); setChanged(true); }}>+ New section</Button>}
        {canEdit && ["PF","EL","AC"].includes(TR.prefix) && <Button variant="secondary" onClick={() => { if (window.confirm("Reset the whole price list to the original starting prices? Your changes will be lost.")) { setLib(defaultLibrary({ PF: "prefab", EL: "electrical", AC: "hvac" }[TR.prefix])); setChanged(true); } }}>Reset to original</Button>}
      </div>
      <div style={{ height: 10 }} />
      <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr><Th>English</Th><Th>Français</Th><Th right>Qty</Th><Th>Unit</Th><Th right>Price (ZAR)</Th><Th>Flags</Th><Th></Th></tr></thead>
        <tbody>
          {sec.items.map((a, i) => (
            <tr key={i}>
              <Td><input style={txtStyle} disabled={!canEdit} value={a[3]} onChange={e => setIt(i, 3, e.target.value)} /></Td>
              <Td><input style={txtStyle} disabled={!canEdit} value={a[2]} onChange={e => setIt(i, 2, e.target.value)} /></Td>
              <Td right><input type="number" step="any" style={{ ...numStyle, width: 70 }} disabled={!canEdit} value={a[0]} onChange={e => setIt(i, 0, e.target.value === "" ? "" : parseFloat(e.target.value))} /></Td>
              <Td><select disabled={!canEdit} style={{ ...inputStyle, width: 80, padding: "5px 4px" }} value={a[1]} onChange={e => setIt(i, 1, e.target.value)}>{PF_UNITS.map(x => <option key={x} value={x}>{pfUnitLabel(x)}</option>)}</select></Td>
              <Td right><input type="number" step="any" style={numStyle} disabled={!canEdit} value={a[4]} onChange={e => setIt(i, 4, e.target.value === "" ? "" : parseFloat(e.target.value))} /></Td>
              <Td><input style={{ ...inputStyle, width: 60, padding: "5px 6px" }} disabled={!canEdit} value={a[5] || ""} title="o = optional, s = scales with unit size, n = indicative price, q = price to be quoted" onChange={e => setIt(i, 5, e.target.value.replace(/[^osnq]/g, ""))} /></Td>
              <Td>{canEdit && <button onClick={() => upd(s => { s.items.splice(i, 1); })} style={{ border: 0, background: "none", cursor: "pointer", color: COLORS.rust, fontSize: 16 }}>✕</button>}</Td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {canEdit && <div style={{ marginTop: 10 }}><Button variant="secondary" onClick={() => upd(s => { s.items.push([1, "pcs", "", "", 0, ""]); })}>+ Add item</Button></div>}
      <div style={{ fontSize: 11, color: COLORS.textMute, marginTop: 8 }}>Flags: o = optional item · s = quantity scales with the unit size · n = indicative price · q = price to be quoted (enter it when you get the supplier quote).</div>
    </Card>
  );
}

// ---------- internal breakdown (also used for printing) ----------
export function PrefabBreakdownDoc({ est, vatRate }) {
  const d = est.d, C = calcPrefab(d, vatRate);
  const tdS = { padding: "3px 6px", borderBottom: `1px solid ${COLORS.line}`, fontSize: 11 };
  const r = { textAlign: "right" };
  return (
    <div>
      <div className="ledger-serif" style={{ fontSize: 20, fontWeight: 700 }}>{(TRADES[est.trade] || TRADES.prefab).label} estimate – {est.name}</div>
      <div style={{ fontSize: 11, color: COLORS.textMute, marginBottom: 12 }}>{est.number} Rev {est.rev} · {est.client} · {est.date} · {est.status}</div>
      {d.units.map((u, ui) => (
        <div key={u.id} style={{ marginBottom: 16 }}>
          <div style={{ background: COLORS.ink, color: "#fff", padding: "5px 8px", fontWeight: 700, fontSize: 12 }}>{ui + 1}. {u.name.toUpperCase()}{Number(u.qty) > 1 ? ` × ${u.qty}` : ""}</div>
          {u.secs.map((s, si) => (
            <table key={s.id} style={{ width: "100%", borderCollapse: "collapse", marginBottom: 6, breakInside: "avoid" }}>
              <thead><tr><th style={{ ...tdS, textAlign: "left", fontWeight: 700 }} colSpan={4}>{s.name} ({s.cur})</th><th style={{ ...tdS, ...r }}>Price</th><th style={{ ...tdS, ...r }}>Total</th></tr></thead>
              <tbody>
                {s.items.filter(i => i.on).map((i, k) => <tr key={k}><td style={tdS}>{i.desc}</td><td style={{ ...tdS, ...r }}>{fmtQty(i.q)}</td><td style={tdS}>{i.st ? (i.st.kind === "m" ? `× ${i.st.len} m` : "") : pfUnitLabel(i.u)}</td><td style={tdS}></td><td style={{ ...tdS, ...r }}>{fmtQty(i.p)}</td><td style={{ ...tdS, ...r }}>{fmtQty(lineTotal(i))}</td></tr>)}
                <tr><td style={{ ...tdS, fontWeight: 700 }} colSpan={5}>Total {s.name}</td><td style={{ ...tdS, ...r, fontWeight: 700 }}>{fmtCur(secTotal(s), s.cur)}{s.cur !== "ZAR" ? ` = ${fmtMoney(C.units[ui].secs[si].zar)}` : ""}</td></tr>
              </tbody>
            </table>
          ))}
          <div style={{ textAlign: "right", fontWeight: 700, fontSize: 12 }}>Unit total: {fmtMoney(C.units[ui].one)}{Number(u.qty) > 1 ? ` × ${u.qty} = ${fmtMoney(C.units[ui].all)}` : ""}</div>
        </div>
      ))}
      <div style={{ background: COLORS.ink, color: "#fff", padding: "5px 8px", fontWeight: 700, fontSize: 12 }}>PROJECT SUMMARY</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}><tbody>
        {[["Subtotal", C.sub], ...(C.mk ? [[`Markup (${d.markup}%)`, C.mk]] : []), ...(C.dc ? [[`Discount (${d.discount}%)`, -C.dc]] : []), ["Total excl. VAT", C.net], ...(vatRate > 0 ? [[`VAT (${vatRate}%)`, C.vat]] : []), [vatRate > 0 ? "FINAL PRICE" : "TOTAL", C.final]].map(([l, v], i) => <tr key={i}><td style={tdS}>{l}</td><td style={{ ...tdS, ...r, fontWeight: i === 0 ? 400 : 700 }}>{fmtMoney(v)}</td></tr>)}
      </tbody></table>
    </div>
  );
}
