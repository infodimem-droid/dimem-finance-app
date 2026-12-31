import React, { useState, useEffect, useMemo, useRef } from "react";
import BoqImportButton from "./boqImport.jsx";
import { supabase } from "../supabaseClient";
import { FilterBar, EMPTY_FILTER, applyFilter, COLORS, Card, SectionTitle, StatBlock, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, fmtQty, todayISO, downloadCSV, sentenceCase } from "../ui.jsx";
import { OLD_ESTIMATES } from "./oldEstimates.js";
import {
  LABOUR_CATS, LABOUR_UNITS, MANUAL_UNITS, EQUIP_UNITS, EST_STATUSES,
  makeSection, NEW_LINE, materialToLine, calcSection, calcEstimate, nextEstimateNumber, searchMaterials, lineFormula, newId,
} from "./steelCalc.js";

const numStyle = { ...inputStyle, width: 90, textAlign: "right", padding: "5px 6px" };
const txtStyle = { ...inputStyle, minWidth: 150, padding: "5px 6px" };
const STATUS_COLOR = { Draft: COLORS.textMute, Sent: COLORS.brass, Approved: COLORS.green, Completed: COLORS.ink };

function fromDb(r) {
  return {
    id: r.id, number: r.number || "", name: r.name || "", client: r.client_name || "", caddr: r.client_address || "",
    date: r.est_date, rev: r.rev || 0, status: r.status, scope: r.scope || "", galv: Number(r.galv) || 0,
    secs: Array.isArray(r.secs) && r.secs.length ? r.secs : [makeSection("Structure", 15)], projectId: r.project_id, quoteRef: r.quote_ref, clientId: r.client_id || null,
  };
}
function toDb(e) {
  return {
    number: e.number, name: e.name, client_name: e.client, client_address: e.caddr, est_date: e.date || todayISO(), rev: Number(e.rev) || 0,
    status: e.status, scope: e.scope, galv: Number(e.galv) || 0, secs: e.secs, project_id: e.projectId || null, quote_ref: e.quoteRef || null, client_id: e.clientId || null,
    updated_at: new Date().toISOString(),
  };
}

export default function SteelModule({ vatRegistered, vatRate, onPrint, onCreateQuote, projects, clients = [], reloadProjects, canEdit = true }) {
  const [estimates, setEstimates] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [settings, setSettings] = useState(null);
  const [curId, setCurId] = useState(null);
  const [view, setView] = useState("list");
  const [secIdx, setSecIdx] = useState(0);
  const [saveState, setSaveState] = useState("saved");
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const dirty = useRef(false);

  const effVat = vatRegistered ? vatRate : 0;
  const cur = estimates.find(e => e.id === curId) || null;

  // ---------- loading ----------
  async function loadMaterials() {
    let all = [], from = 0;
    for (;;) {
      const { data, error } = await supabase.from("steel_materials").select("*").order("category").order("name").range(from, from + 999);
      if (error) { setMsg("Could not load the price list: " + error.message); break; }
      all = all.concat(data);
      if (data.length < 1000) break;
      from += 1000;
    }
    setMaterials(all);
  }
  async function loadEstimates() {
    const { data, error } = await supabase.from("steel_estimates").select("*").order("created_at", { ascending: false });
    if (error) setMsg("Could not load estimates: " + error.message);
    else setEstimates(data.map(fromDb));
  }
  async function loadSettings() {
    const { data } = await supabase.from("steel_settings").select("*").limit(1).maybeSingle();
    if (data) setSettings(data);
  }
  useEffect(() => {
    (async () => {
      await Promise.all([loadEstimates(), loadMaterials(), loadSettings()]);
      setLoading(false);
    })();
  }, []);

  // First time here: the price list is empty, so fill it from the Macsteel + fasteners lists automatically.
  const autoSeeded = useRef(false);
  useEffect(() => {
    if (loading || autoSeeded.current || materials.length > 0 || !canEdit) return;
    autoSeeded.current = true;
    importSeed(true);
  }, [loading, materials.length, canEdit]);

  // ---------- autosave ----------
  useEffect(() => {
    if (!dirty.current || !cur) return;
    setSaveState("saving");
    const t = setTimeout(async () => {
      const { error } = await supabase.from("steel_estimates").update(toDb(cur)).eq("id", cur.id);
      dirty.current = false;
      setSaveState(error ? "error" : "saved");
      if (error) setMsg("Save failed: " + error.message);
    }, 700);
    return () => clearTimeout(t);
  }, [estimates, curId]);

  function edit(fn) {
    if (!canEdit) return;
    dirty.current = true;
    setEstimates(list => list.map(e => {
      if (e.id !== curId) return e;
      const c = JSON.parse(JSON.stringify(e));
      fn(c);
      return c;
    }));
  }
  const sec = cur ? cur.secs[Math.min(secIdx, cur.secs.length - 1)] : null;
  const editSec = fn => edit(e => fn(e.secs[Math.min(secIdx, e.secs.length - 1)], e));

  // ---------- estimate actions ----------
  async function createEstimate() {
    const row = {
      number: nextEstimateNumber(estimates), name: "New project", est_date: todayISO(), galv: settings?.galv ?? 14,
      secs: [makeSection("Structure", settings?.markup ?? 15)],
    };
    const { data, error } = await supabase.from("steel_estimates").insert(row).select().single();
    if (error) { setMsg("Could not create estimate: " + error.message); return; }
    setEstimates(l => [fromDb(data), ...l]); setCurId(data.id); setSecIdx(0); setView("costing");
  }
  async function importNew(secs, fname) {
    const SU = { pcs: "Each", m: "Meter", m2: "m²", m3: "Each", kg: "Kg", t: "Ton", set: "Set", lot: "Lump sum", day: "Each", h: "Each", l: "Each", box: "Each", pers: "Each" };
    const title = (fname || "Imported BOQ").replace(/\.\w+$/, "");
    const ss = secs.map(sc => { const ns = makeSection(sc.name, settings?.markup ?? 15); ns.cust = sc.items.map(it => ({ desc: it.desc, unit: SU[it.unit] || "Each", qty: it.qty, len: 0, kg: 0, uc: it.rate, galv: false, gr: null })); return ns; });
    const row = { number: nextEstimateNumber(estimates), name: title, est_date: todayISO(), galv: settings?.galv ?? 14, secs: ss };
    const { data, error } = await supabase.from("steel_estimates").insert(row).select().single();
    if (error) { setMsg("Could not import: " + error.message); return; }
    setEstimates(l => [fromDb(data), ...l]); setCurId(data.id); setSecIdx(0); setView("costing");
    setMsg(`Tender list imported: ${secs.reduce((a, x) => a + x.items.length, 0)} items in ${secs.length} sections. Each section is a tab – enter your rates in the "Manual materials" table (Unit cost column).`);
  }
  const missingOld = OLD_ESTIMATES.filter(o => !estimates.some(e => e.number === o.number && e.rev === o.rev));
  async function loadOld() {
    if (!window.confirm(`Add ${missingOld.length} old estimation(s) (Q2026-001 …) to the list?`)) return;
    const rows = missingOld.map(o => ({ number: o.number, name: o.name, client_name: o.client, est_date: o.date, rev: o.rev, status: o.status, galv: 14, secs: o.secs, client_id: clients.find(c => (c.name || "").toLowerCase() === o.client.toLowerCase())?.id || null }));
    const { error } = await supabase.from("steel_estimates").insert(rows);
    if (error) { setMsg("Could not add the old estimations: " + error.message); return; }
    setMsg(`${rows.length} old estimation(s) added. Open any of them to edit.`); loadEstimates();
  }
  async function newRevision(e) {
    const row = { ...toDb(e), rev: e.rev + 1, status: "Draft", quote_ref: null };
    const { data, error } = await supabase.from("steel_estimates").insert(row).select().single();
    if (error) { setMsg("Could not create revision: " + error.message); return; }
    setEstimates(l => [fromDb(data), ...l]); setCurId(data.id); setSecIdx(0); setView("costing");
  }
  async function deleteEstimate(e) {
    if (!window.confirm(`Delete estimate ${e.number} – ${e.name}?`)) return;
    const { error } = await supabase.from("steel_estimates").delete().eq("id", e.id);
    if (error) { setMsg("Delete failed: " + error.message); return; }
    setEstimates(l => l.filter(x => x.id !== e.id)); if (curId === e.id) { setCurId(null); setView("list"); }
  }
  async function setStatusDirect(e, status) {
    setEstimates(l => l.map(x => (x.id === e.id ? { ...x, status } : x)));
    await supabase.from("steel_estimates").update({ status, updated_at: new Date().toISOString() }).eq("id", e.id);
  }
  function openEst(e, v = "costing") { setCurId(e.id); setSecIdx(0); setView(v); }

  // The estimate is only a worksheet. This turns it into a real quotation in the Quotes tab (normal SQ numbering).
  async function makeQuote(est) {
    const C = calcEstimate(est, effVat);
    const items = est.secs.flatMap((s, i) => [{ type: "section", description: s.name }, { type: "item", description: "Supply, fabricate and install", quantity: 1, unit: "Sum", unitPrice: Math.round(C.t.secs[i] * 100) / 100 }]);
    if (est.quoteRef && !window.confirm(`A quotation (${est.quoteRef}) was already made from this estimate. Create a NEW quotation anyway? (Use this after a revision.)`)) return;
    const ref = await onCreateQuote({
      client: est.client || "Client", project: est.name, items, amount: Math.round(C.t.sell * 100) / 100,
      scope: est.scope, clientAddress: est.caddr, validDays: settings?.valid_days || 30, estimateId: est.id, projectId: est.projectId || null,
    });
    if (!ref) { setMsg("Could not create the quotation. Please try again."); return; }
    const status = est.status === "Draft" ? "Sent" : est.status;
    setEstimates(l => l.map(x => (x.id === est.id ? { ...x, quoteRef: ref, status } : x)));
    await supabase.from("steel_estimates").update({ quote_ref: ref, status, updated_at: new Date().toISOString() }).eq("id", est.id);
    setMsg(`Quotation ${ref} was created. Open the Quotes tab to review, edit, print or send it.`);
  }

  // Projects are born from estimates: copies the estimate data into a new project and links both ways.
  async function makeProject(est) {
    if (est.projectId) { setMsg("This estimate already has a project. Open it in the Projects tab."); return; }
    if (!est.clientId && !window.confirm("This estimate's client is not in your client list. Create the project anyway?")) return;
    const C = calcEstimate(est, 0);
    const row = { code: "P-" + String(est.number || "").replace(/^EST/, ""), name: est.name, client_name: est.client || "", client_id: est.clientId || null, status: "Planned", start_date: todayISO(), end_date: null, budget: Math.round(C.t.sell * 100) / 100, notes: est.scope || "", estimate_id: est.id, estimate_number: est.number };
    const { data, error } = await supabase.from("projects").insert(row).select().single();
    if (error) { setMsg("Could not create the project: " + error.message + " — has the Phase 7 SQL been run?"); return; }
    await supabase.from("steel_estimates").update({ project_id: data.id }).eq("id", est.id);
    if (est.quoteRef) await supabase.from("quotes").update({ project_id: data.id, estimate_id: est.id }).eq("reference", est.quoteRef);
    setEstimates(l => l.map(x => (x.id === est.id ? { ...x, projectId: data.id } : x)));
    if (reloadProjects) reloadProjects();
    setMsg(`Project ${row.code} was created from this estimate. It now shows on the Dashboard project board.`);
  }

  // ---------- price list actions ----------
  async function importSeed(silent) {
    const { default: seedMaterials } = await import("../data/steelMaterials.json");
    if (silent !== true && !window.confirm(`Add the items from the Macsteel price lists and the fasteners list that are not in your price list yet? (${seedMaterials.length} items in total; yours are kept.)`)) return;
    setMsg("Loading price list…");
    const existing = new Set(materials.map(m => m.code + "|" + m.name));
    const rows = seedMaterials.filter(m => !existing.has(m.code + "|" + m.name));
    for (let i = 0; i < rows.length; i += 400) {
      const { error } = await supabase.from("steel_materials").insert(rows.slice(i, i + 400));
      if (error) { setMsg("Import failed: " + error.message); return; }
    }
    await loadMaterials(); setMsg(rows.length ? `Added ${rows.length} items to the price list.` : "Your price list already has everything.");
  }
  async function saveMaterial(m) {
    const row = { category: m.category, name: m.name, code: m.code || "", mass: Number(m.mass) || 0, price: Number(m.price) || 0, unit: m.unit || "m", len: Number(m.len) || 0, source: m.source || "Manual", updated_at: new Date().toISOString() };
    const { error } = m.id ? await supabase.from("steel_materials").update(row).eq("id", m.id) : await supabase.from("steel_materials").insert(row);
    if (error) setMsg("Save failed: " + error.message); else { await loadMaterials(); setMsg("Saved."); }
  }
  async function deleteMaterial(m) {
    if (!window.confirm(`Remove ${m.name} from the price list?`)) return;
    const { error } = await supabase.from("steel_materials").delete().eq("id", m.id);
    if (!error) setMaterials(l => l.filter(x => x.id !== m.id));
  }
  async function saveSettings(s) {
    const { error } = await supabase.from("steel_settings").update({ markup: Number(s.markup) || 0, galv: Number(s.galv) || 0, valid_days: Number(s.valid_days) || 30, terms: s.terms ?? "" }).eq("id", s.id);
    if (error) setMsg("Save failed: " + error.message); else { setSettings(s); setMsg("Settings saved."); }
  }

  const tabs = [
    ["list", "Estimates"], ["costing", "Costing"], ["breakdown", "Breakdown"], ["prices", "Price list"], ["settings", "Defaults"],
  ];

  if (loading) return <Card>Loading steel costing…</Card>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {tabs.map(([k, l]) => {
          const needs = ["costing", "breakdown"].includes(k) && !cur;
          return (
            <button key={k} disabled={needs} onClick={() => setView(k)} className="ledger-btn"
              style={{ border: `1px solid ${view === k ? COLORS.brass : COLORS.line}`, background: view === k ? COLORS.brass : "transparent", color: view === k ? COLORS.onAccent : needs ? COLORS.textMute : COLORS.ink, borderRadius: 18, padding: "6px 16px", fontSize: 13, fontWeight: 600, cursor: needs ? "default" : "pointer" }}>
              {l}
            </button>
          );
        })}
        {cur && <span style={{ marginLeft: "auto", fontSize: 12, color: COLORS.textMute }}>{cur.number} · {cur.name} · {saveState === "saving" ? "Saving…" : saveState === "error" ? "Not saved" : "Saved"}</span>}
      </div>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 6, padding: "8px 12px", fontSize: 13, display: "flex", justifyContent: "space-between" }}><span>{msg}</span><button onClick={() => setMsg(null)} style={{ border: 0, background: "none", cursor: "pointer" }}>✕</button></div>}

      {view === "list" && <EstimateList onLoadOld={missingOld.length && canEdit ? loadOld : null} oldCount={missingOld.length} estimates={estimates} effVat={effVat} onNew={createEstimate} onImportNew={importNew} onOpen={openEst} onRev={newRevision} onDelete={deleteEstimate} onStatus={setStatusDirect} onQuote={makeQuote} onProject={makeProject} projects={projects} canEdit={canEdit} />}
      {view === "costing" && cur && <Costing est={cur} sec={sec} secIdx={Math.min(secIdx, cur.secs.length - 1)} setSecIdx={setSecIdx} edit={edit} editSec={editSec} effVat={effVat} materials={materials} projects={projects} settings={settings} canEdit={canEdit} goPrices={() => setView("prices")} onQuote={() => makeQuote(cur)} onProject={() => makeProject(cur)} clients={clients} />}
      {view === "breakdown" && cur && <Breakdown est={cur} effVat={effVat} onPrint={() => onPrint({ type: "steelBreakdown", payload: { est: cur, vatRate: effVat } })} />}
      {view === "prices" && <PriceList materials={materials} onSeed={importSeed} onSave={saveMaterial} onDelete={deleteMaterial} canEdit={canEdit} />}
      {view === "settings" && settings && <Defaults settings={settings} onSave={saveSettings} canEdit={canEdit} />}
    </div>
  );
}

// ---------- Estimate list ----------
function EstimateList({ onImportNew, onLoadOld, oldCount, estimates, effVat, onNew, onOpen, onRev, onDelete, onStatus, onQuote, onProject, projects, canEdit }) {
  const [flt, setFlt] = useState(EMPTY_FILTER);
  const rows = applyFilter(estimates, flt, "date", "client", ["client", "name", "number", "quoteRef"]).map(e => ({ e, t: calcEstimate(e, effVat).t }));
  const sum = (st, k) => rows.filter(r => st.includes(r.e.status)).reduce((s, r) => s + r.t[k], 0);
  const sell = rows.reduce((s, r) => s + r.t.sell, 0), mk = rows.reduce((s, r) => s + r.t.markup, 0);
  return (
    <>
      <Card>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
          <StatBlock label="Estimates" value={String(estimates.length)} />
          <StatBlock label="Approved / completed" value={fmtMoney(sum(["Approved", "Completed"], "final"))} color={COLORS.green} />
          <StatBlock label="Pending (draft + sent)" value={fmtMoney(sum(["Draft", "Sent"], "final"))} color={COLORS.brass} />
          <StatBlock label="Average markup" value={(sell ? (mk / sell) * 100 : 0).toFixed(1) + "%"} />
        </div>
      </Card>
      <Card>
        <SectionTitle sub="Estimates are your private worksheets. Use “Create quotation” to produce the real quotation in the Quotes tab." right={canEdit && <div style={{ display: "flex", gap: 8 }}>{onLoadOld && <Button data-testid="load-old" variant="secondary" onClick={onLoadOld}>Load old estimations ({oldCount})</Button>}<Button onClick={onNew}>+ New estimate</Button></div>}>Steel estimates (worksheets)</SectionTitle>
        {canEdit && <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", margin: "4px 0 12px", padding: 10, border: `1px dashed ${COLORS.brass}`, borderRadius: 10 }}><span style={{ fontSize: 13 }}><b>Received a tender list / BOQ?</b> Import the Excel or CSV file and it becomes a new estimate – then just add your rates.</span><BoqImportButton label="Import tender list / BOQ" onImport={onImportNew} /></div>}
        <FilterBar f={flt} setF={setFlt} names={estimates.map(e => e.client)} total={estimates.length} shown={rows.length} textPlaceholder="Search client, project or number…" />
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><Th>No.</Th><Th>Project</Th><Th>Client</Th><Th right>Rev</Th><Th>Status</Th><Th right>Total</Th><Th>Quotation</Th><Th>Project</Th><Th></Th></tr></thead>
            <tbody>
              {rows.map(({ e, t }) => (
                <tr key={e.id}>
                  <Td><span className="ledger-mono">{e.number}</span></Td>
                  <Td><a href="#open" onClick={ev => { ev.preventDefault(); onOpen(e); }} style={{ color: COLORS.brass, fontWeight: 600 }}>{e.name}</a></Td>
                  <Td>{e.client}</Td>
                  <Td right>{e.rev}</Td>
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
          </table>
        </div>
      </Card>
    </>
  );
}

// ---------- Costing editor ----------
const F = ({ label, children }) => <div style={{ flex: "1 1 170px" }}><Label>{label}</Label>{children}</div>;

function Costing({ est, sec, secIdx, setSecIdx, edit, editSec, effVat, materials, projects, settings, canEdit, goPrices, onQuote, onProject, clients }) {
  const C = useMemo(() => calcEstimate(est, effVat), [est, effVat]);
  const sc = C.cs[secIdx];
  const [q, setQ] = useState(""), [cat, setCat] = useState("");
  const categories = useMemo(() => [...new Set(materials.map(m => m.category))].sort(), [materials]);
  const results = useMemo(() => searchMaterials(materials, q, cat), [materials, q, cat]);

  const setLine = (key, i, field, value) => editSec(s => { s[key][i][field] = value; });
  const delLine = (key, i) => editSec(s => { s[key].splice(i, 1); });
  const addLine = key => editSec(s => { s[key].push(NEW_LINE[key]()); });
  const num = (key, i, field, style) => (
    <input type="number" step="any" disabled={!canEdit} value={sec[key][i][field] ?? ""} onChange={e => setLine(key, i, field, e.target.value === "" ? "" : parseFloat(e.target.value))} style={style || numStyle} />
  );
  const txt = (key, i, field) => <input type="text" disabled={!canEdit} value={sec[key][i][field] ?? ""} onChange={e => setLine(key, i, field, e.target.value)} style={txtStyle} />;
  const sel = (key, i, field, opts) => <select disabled={!canEdit} value={sec[key][i][field]} onChange={e => setLine(key, i, field, e.target.value)} style={{ ...inputStyle, width: 110, padding: "5px 6px" }}>{opts.map(o => <option key={o}>{o}</option>)}</select>;
  const xBtn = (key, i) => canEdit && <button onClick={() => delLine(key, i)} title="Remove" style={{ border: 0, background: "none", cursor: "pointer", color: COLORS.rust, fontSize: 16 }}>✕</button>;
  const galvCells = (key, i, cost) => (
    <>
      <Td><input type="checkbox" disabled={!canEdit} checked={!!sec[key][i].galv} onChange={e => setLine(key, i, "galv", e.target.checked)} /></Td>
      <Td right><input type="number" step="any" disabled={!canEdit} placeholder={String(est.galv)} value={sec[key][i].gr ?? ""} onChange={e => setLine(key, i, "gr", e.target.value === "" ? null : parseFloat(e.target.value))} style={{ ...numStyle, width: 70 }} /></Td>
      <Td right>{fmtMoney(cost)}</Td>
    </>
  );
  const tbl = (head, body, empty, cols) => (
    <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr>{head.map((h, i) => <Th key={i} right={i > 0}>{h}</Th>)}</tr></thead><tbody>{body}{!body.length && <tr><Td><span style={{ color: COLORS.textMute }}>{empty}</span></Td></tr>}</tbody></table></div>
  );
  const setEst = (field, value) => edit(e => { e[field] = value; });
  const T = sc.t;
  const row = (label, v, bold) => <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderBottom: `1px dashed ${COLORS.line}`, fontWeight: bold ? 700 : 400 }}><span>{label}</span><span className="ledger-mono">{v}</span></div>;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 16 }} className="steel-grid">
      <style>{`@media (min-width: 1000px) { .steel-grid { grid-template-columns: minmax(0,1fr) 320px !important; align-items: start; } .steel-sum { position: sticky; top: 12px; } }`}</style>
      <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
        <Card>
          <SectionTitle>Project</SectionTitle>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            <F label="Project name"><input style={inputStyle} disabled={!canEdit} value={est.name} onChange={e => setEst("name", e.target.value)} /></F>
            <F label="Client (choose from your clients)"><input list="est-clients" placeholder="Start typing to search…" style={inputStyle} disabled={!canEdit} value={est.client} onChange={e => { const v = e.target.value; const c = (clients || []).find(x => x.name === v); setEst("client", v); setEst("clientId", c ? c.id : null); if (c && c.address) setEst("caddr", c.address); }} />
              <datalist id="est-clients">{(clients || []).map(c => <option key={c.id} value={c.name} />)}</datalist>
              {est.client && !est.clientId && <div style={{ fontSize: 11, color: COLORS.rust, marginTop: 3 }}>Not in your client list – pick a client from the list (add new ones in the Clients tab).</div>}</F>
            <F label="Estimate no."><input style={inputStyle} disabled={!canEdit} value={est.number} onChange={e => setEst("number", e.target.value)} /></F>
            <F label="Date"><input type="date" style={inputStyle} disabled={!canEdit} value={est.date || ""} onChange={e => setEst("date", e.target.value)} /></F>
            <F label="Revision"><input type="number" style={inputStyle} disabled={!canEdit} value={est.rev} onChange={e => setEst("rev", e.target.value)} /></F>
            <F label="Status"><select style={inputStyle} disabled={!canEdit} value={est.status} onChange={e => setEst("status", e.target.value)}>{EST_STATUSES.map(s => <option key={s}>{s}</option>)}</select></F>
            <F label="Default galvanizing R/kg"><input type="number" step="any" style={inputStyle} disabled={!canEdit} value={est.galv} onChange={e => setEst("galv", e.target.value === "" ? 0 : parseFloat(e.target.value))} /></F>
            <F label="Project"><div style={{ fontSize: 13, paddingTop: 8 }}>{est.projectId ? <Badge color={COLORS.green}>{(projects || []).find(p => p.id === est.projectId)?.name || "Project created"}</Badge> : <span style={{ color: COLORS.textMute }}>Not created yet – use “Create project” on the right.</span>}</div></F>
          </div>
        </Card>

        <Card>
          <SectionTitle sub={`Everything below belongs to the selected section: ${sec.name}`}>Project sections</SectionTitle>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {est.secs.map((s, i) => <button key={s.id || i} onClick={() => setSecIdx(i)} className="ledger-btn" style={{ border: `1px solid ${i === secIdx ? COLORS.brass : COLORS.line}`, background: i === secIdx ? COLORS.brass : "transparent", color: i === secIdx ? COLORS.onAccent : COLORS.ink, borderRadius: 18, padding: "5px 14px", fontSize: 13, cursor: "pointer" }}>{s.name}</button>)}
            {canEdit && <Button variant="secondary" onClick={() => { edit(e => e.secs.push(makeSection("Section " + (e.secs.length + 1), settings?.markup ?? 15))); setSecIdx(est.secs.length); }}>+ Add section</Button> }
            {canEdit && <BoqImportButton label="Import tender list / BOQ" onImport={(secs) => { const SU = { pcs: "Each", m: "Meter", m2: "m²", m3: "Each", kg: "Kg", t: "Ton", set: "Set", lot: "Lump sum", day: "Each", h: "Each", l: "Each", box: "Each", pers: "Each" }; edit(e => { secs.forEach(sc => { const ns = makeSection(sc.name, settings?.markup ?? 15); ns.cust = sc.items.map(it => ({ desc: it.desc, unit: SU[it.unit] || "Each", qty: it.qty, len: 0, kg: 0, uc: it.rate, galv: false, gr: null })); e.secs.push(ns); }); }); setSecIdx(est.secs.length); }} />}
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12, alignItems: "flex-end" }}>
            <F label="Rename this section"><input style={inputStyle} disabled={!canEdit} value={sec.name} onChange={e => editSec(s => { s.name = e.target.value; })} /></F>
            {canEdit && <Button variant="secondary" onClick={() => { edit(e => { const c = JSON.parse(JSON.stringify(e.secs[secIdx])); c.id = newId(); c.name += " (copy)"; e.secs.push(c); }); setSecIdx(est.secs.length); }}>Duplicate section</Button>}
            {canEdit && <Button variant="danger" onClick={() => { if (est.secs.length < 2) return window.alert("A project needs at least one section."); if (!window.confirm(`Delete section "${sec.name}" and everything in it?`)) return; edit(e => { e.secs.splice(secIdx, 1); }); setSecIdx(Math.max(0, secIdx - 1)); }}>Delete section</Button>}
          </div>
        </Card>

        <Card>
          <SectionTitle sub={materials.length ? `${materials.length} items in your price list` : undefined}>Steel materials</SectionTitle>
          {!materials.length && <div style={{ fontSize: 13, marginBottom: 10 }}>Your steel price list is empty. <a href="#prices" onClick={e => { e.preventDefault(); goPrices(); }} style={{ color: COLORS.brass, fontWeight: 600 }}>Load it on the Price list tab</a>.</div>}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <F label="Search – e.g. 50 x 50 x 3 SHS, 76 x 38 channel, 10mm plate"><input type="search" style={inputStyle} value={q} onChange={e => setQ(e.target.value)} placeholder="Type description, size, category or code…" /></F>
            <F label="Category"><select style={inputStyle} value={cat} onChange={e => setCat(e.target.value)}><option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</select></F>
          </div>
          {(q || cat) && (
            <div style={{ maxHeight: 260, overflow: "auto", border: `1px solid ${COLORS.line}`, borderRadius: 8, marginTop: 8 }}>
              {results.slice(0, 60).map(m => (
                <div key={m.id} onClick={() => canEdit && editSec(s => { s.mats.push(materialToLine(m)); })} style={{ padding: "7px 10px", borderBottom: `1px solid ${COLORS.line}`, cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13 }}>
                  <span>{m.name}<br /><small style={{ color: COLORS.textMute }}>{m.category} {m.code}</small></span>
                  <span className="ledger-mono" style={{ textAlign: "right" }}>{m.unit === "pc" ? `R${fmtQty(m.price)} each` : `${fmtQty(m.mass, 3)} ${m.unit === "ea" ? "kg ea" : "kg/m"} · R${fmtQty(m.price)}/kg`}</span>
                </div>
              ))}
              {!results.length && <div style={{ padding: 10, fontSize: 13 }}>No match</div>}
            </div>
          )}
          <div style={{ height: 12 }} />
          {tbl(["Description", "Length/pc (m)", "Qty", "Total m", "Mass", "Total kg", "Rate R/kg", "Material cost", "Galv?", "Galv R/kg", "Galv cost", ""],
            sec.mats.map((l, i) => (
              <tr key={i}>
                <Td>{l.desc}<br /><small style={{ color: COLORS.textMute }}>{l.code} · {l.cat}</small></Td>
                <Td right>{l.unit === "pc" ? "—" : num("mats", i, "len")}</Td><Td right>{num("mats", i, "qty")}</Td>
                <Td right>{l.unit === "pc" ? "—" : fmtQty(sc.m[i].meters)}</Td>
                <Td right>{num("mats", i, "mass")}<br /><small style={{ color: COLORS.textMute }}>{l.unit === "pc" ? "kg each (optional)" : l.unit === "ea" ? "kg each" : "kg/m"}</small></Td>
                <Td right>{fmtQty(sc.m[i].kg)}</Td>
                <Td right>{num("mats", i, "rate")}<br /><small style={{ color: COLORS.textMute }}>{l.unit === "pc" ? "R each · " : ""}list {fmtMoney(l.orig)}</small></Td>
                <Td right>{fmtMoney(sc.m[i].cost)}</Td>
                {galvCells("mats", i, sc.m[i].galv)}
                <Td>{xBtn("mats", i)}</Td>
              </tr>
            )), "No steel added yet – search above.")}
        </Card>

        <Card>
          <SectionTitle>Other / manual materials</SectionTitle>
          {tbl(["Description", "Unit", "Qty", "Length (m)", "Total kg", "Unit cost", "Cost", "Galv?", "Galv R/kg", "Galv cost", ""],
            sec.cust.map((l, i) => (
              <tr key={i}><Td>{txt("cust", i, "desc")}</Td><Td>{sel("cust", i, "unit", MANUAL_UNITS)}</Td><Td right>{num("cust", i, "qty")}</Td><Td right>{num("cust", i, "len")}</Td><Td right>{num("cust", i, "kg")}</Td><Td right>{num("cust", i, "uc")}</Td><Td right>{fmtMoney(sc.c[i].cost)}</Td>{galvCells("cust", i, sc.c[i].galv)}<Td>{xBtn("cust", i)}</Td></tr>
            )), "No manual items.")}
          <div style={{ height: 10 }} />{canEdit && <Button variant="secondary" onClick={() => addLine("cust")}>+ Add manual item</Button>}
        </Card>

        <Card>
          <SectionTitle>Labour</SectionTitle>
          {tbl(["Description", "Category", "Qty", "Rate per", "Rate (R)", "Total", ""],
            sec.lab.map((l, i) => (
              <tr key={i}><Td>{txt("lab", i, "desc")}</Td><Td>{sel("lab", i, "cat", LABOUR_CATS)}</Td>
                <Td right>{num("lab", i, "qty")}{l.unit === "Kg" && canEdit && <><br /><a href="#kg" onClick={e => { e.preventDefault(); setLine("lab", i, "qty", Math.round(T.kg * 100) / 100); }} style={{ fontSize: 11, color: COLORS.brass }}>= section steel kg</a></>}</Td>
                <Td>{sel("lab", i, "unit", LABOUR_UNITS)}</Td><Td right>{num("lab", i, "rate")}</Td><Td right>{fmtMoney(sc.lab[i].cost)}</Td><Td>{xBtn("lab", i)}</Td></tr>
            )), "No labour lines.")}
          <div style={{ height: 10 }} />{canEdit && <Button variant="secondary" onClick={() => addLine("lab")}>+ Add labour line</Button>}
        </Card>

        <Card>
          <SectionTitle>Equipment</SectionTitle>
          {tbl(["Equipment", "Qty", "Unit", "Rate", "Cost", ""],
            sec.eq.map((l, i) => (<tr key={i}><Td>{txt("eq", i, "desc")}</Td><Td right>{num("eq", i, "qty")}</Td><Td>{sel("eq", i, "unit", EQUIP_UNITS)}</Td><Td right>{num("eq", i, "rate")}</Td><Td right>{fmtMoney(sc.eq[i].cost)}</Td><Td>{xBtn("eq", i)}</Td></tr>)), "None.")}
          <div style={{ height: 10 }} />{canEdit && <Button variant="secondary" onClick={() => addLine("eq")}>+ Add equipment</Button>}
        </Card>

        <Card>
          <SectionTitle>Subcontractors</SectionTitle>
          {tbl(["Subcontractor work", "Supplier", "Cost", ""],
            sec.sub.map((l, i) => (<tr key={i}><Td>{txt("sub", i, "desc")}</Td><Td>{txt("sub", i, "sup")}</Td><Td right>{num("sub", i, "cost")}</Td><Td>{xBtn("sub", i)}</Td></tr>)), "None (e.g. powder coating, laser cutting, sandblasting).")}
          <div style={{ height: 10 }} />{canEdit && <Button variant="secondary" onClick={() => addLine("sub")}>+ Add subcontractor</Button>}
        </Card>

        <Card>
          <SectionTitle>Scope of work (shown on quotation)</SectionTitle>
          <textarea disabled={!canEdit} style={{ ...inputStyle, minHeight: 80 }} value={est.scope} onChange={e => setEst("scope", e.target.value)} />
          <div style={{ height: 10 }} /><Label>Client address</Label>
          <textarea disabled={!canEdit} style={{ ...inputStyle, minHeight: 60 }} value={est.caddr} onChange={e => setEst("caddr", e.target.value)} />
        </Card>
      </div>

      <div className="steel-sum">
        <Card>
          <SectionTitle>Section: {sec.name}</SectionTitle>
          {row("Steel materials", fmtMoney(T.steel))}{row("Manual materials", fmtMoney(T.cust))}{row("Galvanizing", fmtMoney(T.galv))}
          {row("Fabrication & other labour", fmtMoney(T.fab))}{row("Installation labour", fmtMoney(T.inst))}{row("Equipment", fmtMoney(T.eq))}{row("Subcontractors", fmtMoney(T.sub))}
          {row("Direct cost", fmtMoney(T.direct), true)}
          {row("Steel in section", `${fmtQty(T.kg)} kg · ${fmtQty(T.meters)} m`)}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 0" }}><span>Markup %</span><input type="number" step="any" disabled={!canEdit} style={{ ...numStyle, width: 70 }} value={sec.markup ?? ""} onChange={e => editSec(s => { s.markup = e.target.value === "" ? "" : parseFloat(e.target.value); })} /></div>
          {row("Markup value", fmtMoney(T.markup))}{row("Section total excl. VAT", fmtMoney(T.sell), true)}
          <div style={{ height: 12 }} />
          <div className="ledger-serif" style={{ fontWeight: 600, marginBottom: 6 }}>Whole project</div>
          {est.secs.map((s, i) => <div key={i}>{row(`${i + 1}. ${s.name}`, fmtMoney(C.t.secs[i]))}</div>)}
          {row("Subtotal excl. VAT", fmtMoney(C.t.sell), true)}
          {effVat > 0 && row(`VAT (${effVat}%)`, fmtMoney(C.t.vat))}
          <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 8, fontWeight: 700 }}><span>{effVat > 0 ? "Final price" : "Total"}</span><span className="ledger-mono" style={{ fontSize: 20, color: COLORS.brass }}>{fmtMoney(C.t.final)}</span></div>
          {canEdit && <div style={{ marginTop: 14 }}><Button onClick={onQuote} style={{ width: "100%" }}>Create quotation →</Button>{!est.projectId && <Button variant="secondary" onClick={onProject} style={{ width: "100%", marginTop: 8 }}>Create project from estimate →</Button>}<div style={{ fontSize: 11, color: COLORS.textMute, marginTop: 6 }}>{est.quoteRef ? `Last quotation made from this estimate: ${est.quoteRef} (see the Quotes tab).` : "Makes a real quotation in the Quotes tab with the next SQ number."}</div></div>}
        </Card>
      </div>
    </div>
  );
}

// ---------- Breakdown (internal) ----------
function Breakdown({ est, effVat, onPrint }) {
  const C = calcEstimate(est, effVat), T = C.t;
  const exportCsv = () => {
    const rows = [["Section", "Type", "Description", "Qty", "kg", "Rate", "Cost"]];
    est.secs.forEach((s, si) => {
      const c = C.cs[si];
      s.mats.forEach((l, i) => rows.push([s.name, "Steel", l.desc, l.qty, c.m[i].kg.toFixed(2), l.rate, c.m[i].cost.toFixed(2)]));
      s.cust.forEach((l, i) => rows.push([s.name, "Manual", l.desc, l.qty, l.kg, l.uc, c.c[i].cost.toFixed(2)]));
      s.lab.forEach((l, i) => rows.push([s.name, "Labour", l.desc, l.qty, "", l.rate, c.lab[i].cost.toFixed(2)]));
      s.eq.forEach((l, i) => rows.push([s.name, "Equipment", l.desc, l.qty, "", l.rate, c.eq[i].cost.toFixed(2)]));
      s.sub.forEach(l => rows.push([s.name, "Subcontractor", l.desc, "", "", "", Number(l.cost || 0).toFixed(2)]));
      rows.push([s.name, "Galvanizing", "", "", "", "", c.t.galv.toFixed(2)], [s.name, "Markup " + s.markup + "%", "", "", "", "", c.t.markup.toFixed(2)], [s.name, "SECTION TOTAL", "", "", "", "", c.t.sell.toFixed(2)]);
    });
    downloadCSV(`${est.number} estimation.csv`, rows);
  };
  return (
    <>
      <Card>
        <SectionTitle sub="Internal – shows every calculation. Do not send to the customer.">Estimation breakdown</SectionTitle>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><Button onClick={onPrint}>Print / Save as PDF</Button><Button variant="secondary" onClick={exportCsv}>Export CSV (Excel)</Button></div>
      </Card>
      <Card><SteelBreakdownDoc est={est} vatRate={effVat} /></Card>
    </>
  );
}

export function SteelBreakdownDoc({ est, vatRate }) {
  const C = calcEstimate(est, vatRate), T = C.t;
  const tdS = { padding: "3px 6px", borderBottom: `1px solid ${COLORS.line}`, fontSize: 11 };
  const thS = { ...tdS, color: COLORS.textMute, fontWeight: 600, textAlign: "left" };
  const r = { textAlign: "right" };
  const table = (head, rows) => (
    <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 8 }}>
      <thead><tr>{head.map((h, i) => <th key={i} style={{ ...thS, ...(i ? r : {}) }}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((row, ri) => <tr key={ri}>{row.map((c, i) => <td key={i} style={{ ...tdS, ...(i ? r : {}), fontWeight: row.bold ? 700 : 400 }}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
  const bold = a => { a.bold = true; return a; };
  return (
    <div>
      <div className="ledger-serif" style={{ fontSize: 20, fontWeight: 700 }}>Estimation – {est.name}</div>
      <div style={{ fontSize: 11, color: COLORS.textMute, marginBottom: 12 }}>{est.number} Rev {est.rev} · {est.client} · {est.date} · {est.status}</div>
      {est.secs.map((s, si) => {
        const c = C.cs[si], t = c.t;
        return (
          <div key={si} style={{ marginBottom: 16, breakInside: "avoid" }}>
            <div style={{ background: COLORS.ink, color: "#fff", padding: "5px 8px", fontWeight: 700, fontSize: 12 }}>{si + 1}. {s.name.toUpperCase()}</div>
            {s.mats.length > 0 && table(["Steel", "Qty", "m", "kg", "R/kg", "Cost", "Calculation"], [...s.mats.map((l, i) => [l.desc, fmtQty(l.qty), fmtQty(c.m[i].meters), fmtQty(c.m[i].kg), fmtQty(l.rate), fmtMoney(c.m[i].cost), lineFormula(l, c.m[i])]), bold(["Total steel", "", fmtQty(t.meters), fmtQty(t.kg), "", fmtMoney(t.steel), ""])])}
            {s.cust.length > 0 && table(["Manual materials", "Qty", "Unit", "Unit cost", "Cost"], [...s.cust.map((l, i) => [l.desc, fmtQty(l.qty), l.unit, fmtQty(l.uc), fmtMoney(c.c[i].cost)]), bold(["Total", "", "", "", fmtMoney(t.cust)])])}
            {t.galv > 0 && table(["Galvanizing", "kg", "R/kg", "Cost"], [...s.mats.map((l, i) => (l.galv ? [l.desc, fmtQty(c.m[i].kg), fmtQty(c.m[i].gr), fmtMoney(c.m[i].galv)] : null)).filter(Boolean), ...s.cust.map((l, i) => (l.galv ? [l.desc, fmtQty(l.kg), fmtQty(c.c[i].gr), fmtMoney(c.c[i].galv)] : null)).filter(Boolean), bold(["Total", "", "", fmtMoney(t.galv)])])}
            {s.lab.length > 0 && table(["Labour", "Category", "Qty", "Unit", "Rate", "Cost"], [...s.lab.map((l, i) => [l.desc, l.cat, fmtQty(l.qty), l.unit, fmtQty(l.rate), fmtMoney(c.lab[i].cost)]), bold(["Total", "", "", "", "", fmtMoney(t.lab)])])}
            {s.eq.length > 0 && table(["Equipment", "Qty", "Unit", "Rate", "Cost"], [...s.eq.map((l, i) => [l.desc, fmtQty(l.qty), l.unit, fmtQty(l.rate), fmtMoney(c.eq[i].cost)]), bold(["Total", "", "", "", fmtMoney(t.eq)])])}
            {s.sub.length > 0 && table(["Subcontractors", "Supplier", "Cost"], [...s.sub.map(l => [l.desc, l.sup, fmtMoney(l.cost)]), bold(["Total", "", fmtMoney(t.sub)])])}
            {table(["", ""], [[`Direct cost – ${s.name}`, fmtMoney(t.direct)], [`Markup (${s.markup}%)`, fmtMoney(t.markup)], bold([`SECTION TOTAL – ${s.name.toUpperCase()} (excl. VAT)`, fmtMoney(t.sell)])])}
          </div>
        );
      })}
      <div style={{ background: COLORS.ink, color: "#fff", padding: "5px 8px", fontWeight: 700, fontSize: 12 }}>PROJECT SUMMARY</div>
      {table(["Section", "Direct cost", "Markup", "Section total"], [
        ...est.secs.map((s, i) => [`${i + 1}. ${s.name}`, fmtMoney(C.cs[i].t.direct), fmtMoney(C.cs[i].t.markup), fmtMoney(C.cs[i].t.sell)]),
        bold(["Total (all sections)", fmtMoney(T.direct), fmtMoney(T.markup), fmtMoney(T.sell)]),
        ["Total steel", `${fmtQty(T.kg)} kg`, "", `${fmtQty(T.meters)} m`],
        ...(vatRate > 0 ? [[`VAT (${vatRate}%)`, "", "", fmtMoney(T.vat)]] : []),
        bold([vatRate > 0 ? "FINAL PRICE" : "TOTAL", "", "", fmtMoney(T.final)]),
      ])}
    </div>
  );
}

// ---------- Customer quotation ----------
export function SteelQuoteDoc({ est, vatRate, validDays, terms }) {
  const C = calcEstimate(est, vatRate), t = C.t;
  const vd = new Date(est.date); vd.setDate(vd.getDate() + (Number(validDays) || 30));
  const lead = { display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0", borderBottom: `1px dotted ${COLORS.line}`, fontSize: 13 };
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 20, gap: 16 }}>
        <div style={{ maxWidth: "52%" }}>
          <div style={{ fontSize: 10, color: COLORS.textMute, textTransform: "uppercase" }}>Prepared for</div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>{est.client}</div>
          <div style={{ fontSize: 10, color: COLORS.textMute, whiteSpace: "pre-line" }}>{est.caddr}</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="ledger-serif" style={{ fontSize: 16, fontWeight: 700 }}>Quotation</div>
          <div className="ledger-serif" style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>{est.number}{est.rev ? ` Rev ${est.rev}` : ""}</div>
          <div style={{ fontSize: 11 }}><span style={{ color: COLORS.textMute }}>Date: </span><span className="ledger-mono">{est.date}</span></div>
          <div style={{ fontSize: 11, marginTop: 3 }}><span style={{ color: COLORS.textMute }}>Valid until: </span><span className="ledger-mono">{isNaN(vd) ? "" : vd.toISOString().slice(0, 10)}</span></div>
        </div>
      </div>
      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>Project: {est.name}</div>
      {est.scope && <div style={{ fontSize: 12, whiteSpace: "pre-line", marginBottom: 12 }}>{est.scope}</div>}
      <div style={{ ...lead, fontSize: 11, color: COLORS.textMute, textTransform: "uppercase", borderBottom: `1px solid ${COLORS.textMute}` }}><span>Description</span><span>Amount{vatRate > 0 ? " (excl. VAT)" : ""}</span></div>
      {est.secs.map((s, i) => <div key={i} style={lead}><b>{i + 1}. {sentenceCase(s.name)}</b><span className="ledger-mono">{fmtMoney(t.secs[i])}</span></div>)}
      {vatRate > 0 && <div style={lead}><b>SUBTOTAL</b><b className="ledger-mono">{fmtMoney(t.sell)}</b></div>}
      {vatRate > 0 && <div style={lead}><span>VAT ({vatRate}%)</span><span className="ledger-mono">{fmtMoney(t.vat)}</span></div>}
      <div style={{ ...lead, fontSize: 16 }}><b>TOTAL</b><b className="ledger-mono">{fmtMoney(t.final)}</b></div>
      {terms && <><div className="ledger-mono" style={{ fontSize: 11, textTransform: "uppercase", color: COLORS.textMute, marginTop: 18, marginBottom: 4 }}>Terms &amp; conditions</div><div style={{ whiteSpace: "pre-line", fontSize: 11 }}>{terms}</div></>}
      <div style={{ display: "flex", gap: 40, marginTop: 44 }}>
        <div style={{ flex: 1, borderTop: `1px solid ${COLORS.ink}`, paddingTop: 4, fontSize: 11 }}>Authorised signature</div>
        <div style={{ flex: 1, borderTop: `1px solid ${COLORS.ink}`, paddingTop: 4, fontSize: 11 }}>Client acceptance &amp; date</div>
      </div>
    </div>
  );
}

// ---------- Price list ----------
function PriceList({ materials, onSeed, onSave, onDelete, canEdit }) {
  const [q, setQ] = useState(""), [cat, setCat] = useState("");
  const [editing, setEditing] = useState(null);
  const categories = useMemo(() => [...new Set(materials.map(m => m.category))].sort(), [materials]);
  const results = useMemo(() => (q || cat ? searchMaterials(materials, q, cat, 200) : materials.slice(0, 50)), [materials, q, cat]);
  const stale = materials.filter(m => /201\d/.test(m.source || "")).length;
  return (
    <>
      <Card>
        <SectionTitle sub={`${materials.length} items`} right={canEdit && <div style={{ display: "flex", gap: 8 }}>{<Button onClick={() => setEditing({ category: categories[0] || "", name: "", code: "", mass: 0, price: 0, unit: "m", len: 0, source: "Manual" })}>+ Add item</Button>}<Button variant="secondary" onClick={() => onSeed()}>Add missing items from Macsteel lists</Button></div>}>Steel price list</SectionTitle>
        {stale > 0 && <div style={{ background: COLORS.rustSoft, border: `1px solid ${COLORS.rust}`, borderRadius: 6, padding: "8px 12px", fontSize: 13, marginBottom: 12 }}>{stale} items come from Macsteel Cape lists dated 2014–2017. These prices are out of date — update them with your current supplier prices before quoting. Changing a price here never changes existing estimates.</div>}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 240px" }}><Label>Search</Label><input style={inputStyle} value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. 50 x 50 SHS" /></div>
          <div style={{ flex: "1 1 200px" }}><Label>Category</Label><select style={inputStyle} value={cat} onChange={e => setCat(e.target.value)}><option value="">All</option>{categories.map(c => <option key={c}>{c}</option>)}</select></div>
        </div>
      </Card>
      {editing && (
        <Card>
          <SectionTitle>{editing.id ? "Edit item" : "New item"}</SectionTitle>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {[["category", "Category"], ["name", "Description"], ["code", "Code"], ["mass", "Mass (kg per m, or kg each)", "number"], ["price", "Price (R/kg, or R each for per-piece)", "number"], ["len", "Default length (m) for 'ea' items", "number"], ["source", "Source / date"]].map(([f, l, t]) => (
              <div key={f} style={{ flex: "1 1 180px" }}><Label>{l}</Label><input type={t || "text"} step="any" style={inputStyle} value={editing[f] ?? ""} onChange={e => setEditing({ ...editing, [f]: e.target.value })} /></div>
            ))}
            <div style={{ flex: "1 1 120px" }}><Label>Unit</Label><select style={inputStyle} value={editing.unit} onChange={e => setEditing({ ...editing, unit: e.target.value })}><option value="m">by weight, per metre</option><option value="ea">by weight, each piece</option><option value="pc">priced per piece (fasteners)</option></select></div>
          </div>
          <div style={{ height: 10 }} />
          <div style={{ display: "flex", gap: 8 }}><Button onClick={async () => { await onSave(editing); setEditing(null); }}>Save</Button><Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button></div>
        </Card>
      )}
      <Card>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><Th>Description</Th><Th>Category</Th><Th right>Mass</Th><Th right>R/kg</Th><Th>Source</Th><Th></Th></tr></thead>
            <tbody>
              {results.slice(0, 100).map(m => (
                <tr key={m.id}>
                  <Td>{m.name}<br /><small style={{ color: COLORS.textMute }}>{m.code}</small></Td><Td>{m.category}</Td>
                  <Td right>{m.unit === "pc" ? "—" : `${fmtQty(m.mass, 3)} ${m.unit === "ea" ? "kg ea" : "kg/m"}`}</Td><Td right>{fmtQty(m.price)}{m.unit === "pc" ? " each" : ""}</Td><Td><small>{m.source}</small></Td>
                  <Td style={{ whiteSpace: "nowrap" }}>{canEdit && <><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 6 }} onClick={() => setEditing({ ...m })}>Edit</Button><Button variant="danger" style={{ padding: "3px 10px" }} onClick={() => onDelete(m)}>✕</Button></>}</Td>
                </tr>
              ))}
              {!results.length && <tr><Td><span style={{ color: COLORS.textMute }}>{materials.length ? "No match." : "The price list is empty. Click “Add missing items from Macsteel lists”."}</span></Td></tr>}
            </tbody>
          </table>
        </div>
        {results.length > 100 && <div style={{ fontSize: 12, color: COLORS.textMute, marginTop: 8 }}>Showing 100 of {results.length}. Refine the search.</div>}
      </Card>
    </>
  );
}

// ---------- Defaults ----------
function Defaults({ settings, onSave, canEdit }) {
  const [s, setS] = useState(settings);
  return (
    <Card>
      <SectionTitle sub="Applied to new estimates and quotations. Letterhead and banking details come from the Branding tab; VAT comes from the Dashboard VAT settings.">Defaults for new estimates</SectionTitle>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        {[["markup", "Markup %"], ["galv", "Galvanizing R/kg"], ["valid_days", "Quotation validity (days)"]].map(([f, l]) => (
          <div key={f} style={{ flex: "1 1 160px" }}><Label>{l}</Label><input type="number" step="any" style={inputStyle} disabled={!canEdit} value={s[f]} onChange={e => setS({ ...s, [f]: e.target.value })} /></div>
        ))}
      </div>
      <div style={{ height: 12 }} />{canEdit && <Button onClick={() => onSave(s)}>Save defaults</Button>}
    </Card>
  );
}
