import React, { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { FilterBar, EMPTY_FILTER, applyFilter, COLORS, Card, SectionTitle, StatBlock, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, todayISO, toNum, downloadCSV, uid, stable} from "../ui.jsx";

const n = toNum;
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
export const PO_STATUS = ["Draft", "Ordered", "Received", "Paid", "Cancelled"];
const PO_CATS = ["Materials", "Galvanising", "Consumables", "Transport", "Equipment", "Subcontractor", "Other"];
const SC = { Draft: COLORS.textMute, Ordered: COLORS.brass, Received: COLORS.green, Paid: COLORS.green, Cancelled: COLORS.rust };
export const poTotal = lines => r2((lines || []).reduce((s, l) => s + n(l.qty) * n(l.cost), 0));
const nextNo = list => { const y = new Date().getFullYear(); let m = 0; list.forEach(p => { if (p.number?.startsWith(`PO${y}-`)) m = Math.max(m, parseInt(p.number.slice(7), 10) || 0); }); return `PO${y}-${String(m + 1).padStart(3, "0")}`; };

export default function PurchasingModule({ projects, canEdit, onPrint, onSend, userEmail }) {
  const [list, setList] = useState([]);
  const [budget, setBudget] = useState([]);
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  const [flt, setFlt] = useState(EMPTY_FILTER);
  async function load() {
    const [a, b] = await Promise.all([supabase.from("purchase_orders").select("*").order("created_at", { ascending: false }), supabase.from("job_budget").select("*")]);
    if (a.error) setMsg("Could not load purchase orders: " + a.error.message + " — has the Phase 10 SQL been run?"); else setList(a.data || []);
    setBudget(b.data || []);
  }
  useEffect(() => { load(); }, []);
  const start = () => setF({ number: nextNo(list), supplier: "", supplier_email: "", supplier_address: "", project_id: "", po_date: todayISO(), delivery_date: "", status: "Draft", lines: [{ id: uid(), desc: "", qty: "1", unit: "Each", cost: "", cat: "Materials" }], notes: "" });
  const setLine = (id, p) => setF(x => ({ ...x, lines: x.lines.map(l => (l.id === id ? { ...l, ...p } : l)) }));
  function fillFromSheet() {
    const rows = budget.filter(r => r.project_id === f.project_id && ["Materials", "Consumables", "Transport", "Galvanising", "Equipment", "Subcontractor"].includes(r.category));
    if (!rows.length) { setMsg("This project has no job cost sheet lines yet (open the project in Job Costing)."); return; }
    setF({ ...f, lines: rows.map(r => ({ id: uid(), desc: r.description, qty: String(r.qty), unit: r.unit || "Each", cost: String(r.unit_cost), cat: r.category })) });
  }
  async function save() {
    if (!f.supplier.trim()) { setMsg("Enter the supplier."); return; }
    const p = projects.find(x => x.id === f.project_id);
    const lines = f.lines.filter(l => l.desc.trim() || n(l.cost)).map(l => ({ ...l, qty: n(l.qty), cost: n(l.cost) }));
    const row = { number: f.number, supplier: f.supplier.trim(), supplier_email: f.supplier_email, supplier_address: f.supplier_address, project_id: f.project_id || null, project_name: p?.name || "", po_date: f.po_date, delivery_date: f.delivery_date || null, status: f.status, lines, total: poTotal(lines), notes: f.notes, created_by: userEmail || "" };
    const { error } = f.id ? await supabase.from("purchase_orders").update(row).eq("id", f.id) : await supabase.from("purchase_orders").insert(row);
    if (error) { setMsg("Save failed: " + error.message); return; }
    setF(null); setMsg("Purchase order saved."); load();
  }
  async function setStatus(p, status) { await supabase.from("purchase_orders").update({ status }).eq("id", p.id); load(); }
  async function del(p) { if (window.confirm(`Delete ${p.number}?`)) { await supabase.from("purchase_orders").delete().eq("id", p.id); load(); } }
  const doc = p => ({ po: p });
  const shown = applyFilter(list, flt, "po_date", "supplier", ["number", "supplier", "project_name", "status"]);
  const open = list.filter(p => ["Ordered", "Received"].includes(p.status)).reduce((s, p) => s + n(p.total), 0);
  const F2 = stable("purchasing.jsx:F2:46", ({ k, label, w = 180, type }) => <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label><input type={type || "text"} style={inputStyle} value={f[k] ?? ""} onChange={e => setF({ ...f, [k]: e.target.value })} /></div>);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 10, padding: "8px 12px", fontSize: 13, display: "flex", justifyContent: "space-between" }}><span>{msg}</span><button onClick={() => setMsg(null)} style={{ border: 0, background: "none", cursor: "pointer" }}>✕</button></div>}
      <Card><div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}><StatBlock label="Purchase orders" value={String(list.length)} /><StatBlock label="Ordered / received, not yet paid" value={fmtMoney(open)} /></div>
        <div style={{ fontSize: 12, color: COLORS.textMute, marginTop: 8 }}>Open purchase orders show as “committed” cost on the project's job cost sheet. When the supplier is paid, the bank payment (allocated to the project) becomes the actual cost, and the Bank Inbox offers to mark the purchase order as paid.</div></Card>
      {f && (
        <Card>
          <SectionTitle>{f.id ? "Edit purchase order" : "New purchase order"}</SectionTitle>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <F2 k="number" label="PO number" w={140} /><F2 k="supplier" label="Supplier *" w={220} /><F2 k="supplier_email" label="Supplier e-mail" w={220} />
            <div style={{ flex: "1 1 260px" }}><Label>Project</Label><select data-testid="po-project" style={inputStyle} value={f.project_id} onChange={e => setF({ ...f, project_id: e.target.value })}><option value="">— none —</option>{projects.map(p => <option key={p.id} value={p.id}>{p.code ? p.code + " – " : ""}{p.name}</option>)}</select></div>
            <F2 k="po_date" label="Date" type="date" w={150} /><F2 k="delivery_date" label="Delivery date" type="date" w={150} />
            <div style={{ flex: "1 1 150px" }}><Label>Status</Label><select style={inputStyle} value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>{PO_STATUS.map(s => <option key={s}>{s}</option>)}</select></div>
          </div>
          <div style={{ margin: "12px 0 6px", display: "flex", gap: 8, alignItems: "center" }}><b>Items</b>{f.project_id && <Button data-testid="po-fill" variant="secondary" onClick={fillFromSheet}>Fill from project cost sheet</Button>}</div>
          {f.lines.map(l => <div key={l.id} style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
            <input style={{ ...inputStyle, flex: "3 1 260px", padding: "5px 8px" }} placeholder="Description" value={l.desc} onChange={e => setLine(l.id, { desc: e.target.value })} />
            <input style={{ ...inputStyle, width: 70, textAlign: "right", padding: "5px 6px" }} value={l.qty} onChange={e => setLine(l.id, { qty: e.target.value.replace(",", ".") })} />
            <input style={{ ...inputStyle, width: 80, padding: "5px 6px" }} value={l.unit} onChange={e => setLine(l.id, { unit: e.target.value })} />
            <input style={{ ...inputStyle, width: 100, textAlign: "right", padding: "5px 6px" }} placeholder="Cost each" value={l.cost} onChange={e => setLine(l.id, { cost: e.target.value.replace(",", ".") })} />
            <select style={{ ...inputStyle, width: 130, padding: "5px 6px" }} value={l.cat} onChange={e => setLine(l.id, { cat: e.target.value })}>{PO_CATS.map(c => <option key={c}>{c}</option>)}</select>
            <span style={{ width: 100, textAlign: "right", alignSelf: "center" }}>{fmtMoney(n(l.qty) * n(l.cost))}</span>
            <button type="button" onClick={() => setF({ ...f, lines: f.lines.filter(x => x.id !== l.id) })} style={{ border: 0, background: "none", color: COLORS.rust, cursor: "pointer" }}>✕</button></div>)}
          <Button variant="secondary" onClick={() => setF({ ...f, lines: [...f.lines, { id: uid(), desc: "", qty: "1", unit: "Each", cost: "", cat: "Materials" }] })}>+ Add item</Button>
          <div style={{ textAlign: "right", fontSize: 15, margin: "8px 0" }}>Total: <b>{fmtMoney(poTotal(f.lines))}</b></div>
          <F2 k="notes" label="Notes / delivery instructions" w={400} />
          <div style={{ height: 12 }} /><div style={{ display: "flex", gap: 8 }}><Button onClick={save}>Save purchase order</Button><Button variant="secondary" onClick={() => setF(null)}>Cancel</Button></div>
        </Card>)}
      <Card>
        <SectionTitle right={<div style={{ display: "flex", gap: 8 }}>{canEdit && <Button onClick={start}>+ New purchase order</Button>}<Button variant="secondary" onClick={() => downloadCSV("purchase-orders.csv", [["Number", "Date", "Supplier", "Project", "Status", "Total"], ...list.map(p => [p.number, p.po_date, p.supplier, p.project_name, p.status, p.total])])}>Export CSV</Button></div>}>Purchase orders</SectionTitle>
        <FilterBar f={flt} setF={setFlt} names={list.map(p => p.supplier)} total={list.length} shown={shown.length} textPlaceholder="Search PO, supplier, project…" />
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><Th>PO</Th><Th>Date</Th><Th>Supplier</Th><Th>Project</Th><Th right>Total</Th><Th>Status</Th><Th></Th></tr></thead>
          <tbody>{shown.map(p => <tr key={p.id}><Td><b>{p.number}</b></Td><Td>{p.po_date}</Td><Td>{p.supplier}</Td><Td>{p.project_name}</Td><Td right>{fmtMoney(p.total)}</Td>
            <Td>{canEdit ? <select style={{ ...inputStyle, width: 120, padding: "3px 6px", color: SC[p.status] }} value={p.status} onChange={e => setStatus(p, e.target.value)}>{PO_STATUS.map(s => <option key={s}>{s}</option>)}</select> : <Badge color={SC[p.status]}>{p.status}</Badge>}</Td>
            <Td style={{ whiteSpace: "nowrap" }}><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => onPrint({ type: "purchaseOrder", payload: doc(p) })}>Print</Button><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => onSend({ kind: "purchase_order", ref: p.number, clientName: p.supplier, clientEmail: p.supplier_email, project: p.project_name, printTarget: { type: "purchaseOrder", payload: doc(p) }, filename: `Purchase order ${p.number}` })}>E-mail</Button>{canEdit && <><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => setF({ ...p, project_id: p.project_id || "", delivery_date: p.delivery_date || "", lines: (p.lines || []).map(l => ({ ...l, id: uid(), qty: String(l.qty), cost: String(l.cost) })) })}>Edit</Button><Button variant="danger" style={{ padding: "3px 10px" }} onClick={() => del(p)}>✕</Button></>}</Td></tr>)}
            {!shown.length && <tr><Td><span style={{ color: COLORS.textMute }}>No purchase orders.</span></Td></tr>}</tbody>
        </table></div>
      </Card>
    </div>
  );
}

export function PurchaseOrderDoc({ po }) {
  const c = { padding: "5px 6px", borderBottom: `1px solid ${COLORS.line}`, fontSize: 11.5 }, r = { ...c, textAlign: "right" };
  return (
    <div>
      <div className="ledger-serif" style={{ fontSize: 22, fontWeight: 700 }}>Purchase order</div>
      <div style={{ fontSize: 13, marginBottom: 12 }}><b>{po.number}</b> · {po.po_date}{po.delivery_date ? ` · Delivery required: ${po.delivery_date}` : ""}</div>
      <div style={{ display: "flex", gap: 30, marginBottom: 14, fontSize: 12 }}>
        <div><div style={{ fontSize: 10, color: COLORS.textMute, textTransform: "uppercase" }}>Supplier</div><b>{po.supplier}</b><div>{po.supplier_address}</div><div>{po.supplier_email}</div></div>
        {po.project_name && <div><div style={{ fontSize: 10, color: COLORS.textMute, textTransform: "uppercase" }}>Project / job</div><b>{po.project_name}</b></div>}
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>{["Description", "Qty", "Unit", "Cost each", "Amount"].map((h, i) => <th key={h} style={{ ...c, textAlign: i > 0 ? "right" : "left", color: COLORS.textMute, borderBottom: `2px solid ${COLORS.ink}` }}>{h}</th>)}</tr></thead>
        <tbody>{(po.lines || []).map((l, i) => <tr key={i}><td style={c}>{l.desc}</td><td style={r}>{l.qty}</td><td style={r}>{l.unit}</td><td style={r}>{fmtMoney(l.cost)}</td><td style={r}>{fmtMoney(n(l.qty) * n(l.cost))}</td></tr>)}
          <tr><td style={{ ...c, fontWeight: 700 }} colSpan={4}>TOTAL (excl. VAT unless stated)</td><td style={{ ...r, fontWeight: 700 }}>{fmtMoney(po.total)}</td></tr></tbody>
      </table>
      {po.notes && <div style={{ marginTop: 12, fontSize: 12, whiteSpace: "pre-line" }}><b>Notes:</b> {po.notes}</div>}
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 40, fontSize: 11 }}><div style={{ borderTop: `1px solid ${COLORS.ink}`, width: 220, paddingTop: 4 }}>Authorised by</div><div style={{ borderTop: `1px solid ${COLORS.ink}`, width: 220, paddingTop: 4 }}>Supplier acknowledgement</div></div>
    </div>
  );
}
