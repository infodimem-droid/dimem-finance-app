import React, { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { FilterBar, EMPTY_FILTER, applyFilter, COLORS, Card, SectionTitle, StatBlock, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, todayISO, toNum, downloadCSV, stable} from "../ui.jsx";

const n = toNum;
const STATUSES = ["Active", "In repair", "Retired"];
const addDays = (iso, d) => { const x = new Date(`${iso}T12:00:00`); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };

export default function AssetsModule({ canEdit }) {
  const [assets, setAssets] = useState([]);
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [flt, setFlt] = useState(EMPTY_FILTER);
  async function load() {
    const { data, error } = await supabase.from("assets").select("*").order("name");
    if (error) setMsg("Could not load assets: " + error.message + " — has the Phase 5 SQL been run?"); else setAssets(data || []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);
  const today = todayISO(), soon = addDays(today, 30);
  const state = a => a.status === "Retired" || !a.next_service ? "" : a.next_service < today ? "overdue" : a.next_service <= soon ? "soon" : "ok";
  const rows = assets.map(a => ({ ...a, svc: state(a) }));
  const shown = applyFilter(rows, flt, "__d", "category", ["name", "code", "serial", "assigned_to", "location", "category"]);
  const overdue = rows.filter(a => a.svc === "overdue").length, due = rows.filter(a => a.svc === "soon").length;
  async function save(a) {
    const interval = Math.round(n(a.service_interval_days));
    let next = a.next_service || null;
    if (!next && interval > 0 && a.last_service) next = addDays(a.last_service, interval);
    const row = { code: a.code || "", name: (a.name || "").trim(), category: a.category || "", serial: a.serial || "", purchase_date: a.purchase_date || null, purchase_cost: n(a.purchase_cost), location: a.location || "", assigned_to: a.assigned_to || "", status: a.status || "Active", service_interval_days: interval, last_service: a.last_service || null, next_service: next, notes: a.notes || "" };
    if (!row.name) { setMsg("Enter the asset name."); return; }
    const { error } = a.id ? await supabase.from("assets").update(row).eq("id", a.id) : await supabase.from("assets").insert(row);
    if (error) { setMsg("Save failed: " + error.message); return; }
    setEdit(null); setMsg("Asset saved."); load();
  }
  async function serviced(a) {
    const next = n(a.service_interval_days) > 0 ? addDays(today, Math.round(n(a.service_interval_days))) : null;
    await supabase.from("assets").update({ last_service: today, next_service: next }).eq("id", a.id);
    setMsg(`${a.name} marked as serviced today.${next ? " Next service: " + next : ""}`); load();
  }
  async function remove(a) { if (!window.confirm(`Delete "${a.name}"?`)) return; await supabase.from("assets").delete().eq("id", a.id); load(); }
  if (loading) return <Card>Loading assets…</Card>;
  const F = stable("assets.jsx:F:43", ({ label, f, type, w = 160 }) => <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label><input type={type || "text"} step="any" style={inputStyle} value={edit[f] ?? ""} onChange={e => setEdit({ ...edit, [f]: e.target.value })} /></div>);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 10, padding: "8px 12px", fontSize: 13, display: "flex", justifyContent: "space-between" }}><span>{msg}</span><button onClick={() => setMsg(null)} style={{ border: "none", background: "none", cursor: "pointer", color: COLORS.ink }}>✕</button></div>}
      {edit && (
        <Card>
          <SectionTitle>{edit.id ? "Edit asset" : "New asset"}</SectionTitle>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <F label="Asset no." f="code" w={110} /><F label="Name" f="name" w={240} /><F label="Category (e.g. Welder, Vehicle)" f="category" /><F label="Serial / reg. no." f="serial" />
            <F label="Purchase date" f="purchase_date" type="date" w={150} /><F label="Purchase cost (R)" f="purchase_cost" type="number" w={150} />
            <F label="Location" f="location" /><F label="Assigned to" f="assigned_to" />
            <div style={{ flex: "1 1 130px" }}><Label>Status</Label><select style={inputStyle} value={edit.status} onChange={e => setEdit({ ...edit, status: e.target.value })}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select></div>
            <F label="Service every (days)" f="service_interval_days" type="number" w={140} /><F label="Last service" f="last_service" type="date" w={150} /><F label="Next service due" f="next_service" type="date" w={150} />
          </div>
          <div style={{ height: 10 }} /><Label>Notes</Label><textarea style={{ ...inputStyle, minHeight: 50 }} value={edit.notes ?? ""} onChange={e => setEdit({ ...edit, notes: e.target.value })} />
          <div style={{ height: 12 }} /><div style={{ display: "flex", gap: 8 }}><Button onClick={() => save(edit)}>Save asset</Button><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button></div>
        </Card>
      )}
      <Card>
        <div style={{ display: "flex", gap: 28, flexWrap: "wrap" }}>
          <StatBlock label="Assets" value={String(assets.filter(a => a.status !== "Retired").length)} /><StatBlock label="Services overdue" value={String(overdue)} color={overdue ? COLORS.rust : COLORS.textMute} /><StatBlock label="Due in 30 days" value={String(due)} color={due ? COLORS.brass : COLORS.textMute} /><StatBlock label="Purchase value" value={fmtMoney(assets.filter(a => a.status !== "Retired").reduce((s, a) => s + n(a.purchase_cost), 0))} />
        </div>
      </Card>
      <Card>
        <SectionTitle right={<div style={{ display: "flex", gap: 8 }}>{canEdit && <Button onClick={() => setEdit({ status: "Active", service_interval_days: 0 })}>+ New asset</Button>}<Button variant="secondary" onClick={() => downloadCSV("assets.csv", [["No.", "Name", "Category", "Serial", "Location", "Assigned to", "Status", "Last service", "Next service", "Purchase cost"], ...rows.map(a => [a.code, a.name, a.category, a.serial, a.location, a.assigned_to, a.status, a.last_service, a.next_service, a.purchase_cost])])}>CSV</Button></div>}>Assets & equipment</SectionTitle>
        <FilterBar f={flt} setF={setFlt} names={assets.map(a => a.category)} total={assets.length} shown={shown.length} clientLabel="category" textPlaceholder="Search name, serial, person, location…" showMonth={false} />
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><Th>No.</Th><Th>Name</Th><Th>Category</Th><Th>Location / person</Th><Th>Status</Th><Th>Last service</Th><Th>Next service</Th><Th></Th></tr></thead>
          <tbody>
            {shown.map(a => (
              <tr key={a.id}><Td><span className="ledger-mono">{a.code}</span></Td><Td><b>{a.name}</b>{a.serial && <><br /><small style={{ color: COLORS.textMute }}>{a.serial}</small></>}</Td><Td>{a.category}</Td><Td>{a.location}{a.assigned_to ? ` · ${a.assigned_to}` : ""}</Td>
                <Td><Badge color={a.status === "Active" ? COLORS.green : a.status === "In repair" ? COLORS.rust : COLORS.textMute}>{a.status}</Badge></Td>
                <Td><span className="ledger-mono">{a.last_service || "—"}</span></Td>
                <Td><span className="ledger-mono">{a.next_service || "—"}</span> {a.svc === "overdue" && <Badge color={COLORS.rust}>OVERDUE</Badge>}{a.svc === "soon" && <Badge color={COLORS.brass}>DUE SOON</Badge>}</Td>
                <Td style={{ whiteSpace: "nowrap" }}>{canEdit && <><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => serviced(a)}>Serviced today</Button><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => setEdit(a)}>Edit</Button><Button variant="danger" style={{ padding: "3px 10px" }} onClick={() => remove(a)}>✕</Button></>}</Td></tr>
            ))}
            {!shown.length && <tr><Td><span style={{ color: COLORS.textMute }}>{assets.length ? "No assets match." : "No assets yet. Click “+ New asset”."}</span></Td></tr>}
          </tbody>
        </table></div>
      </Card>
    </div>
  );
}
