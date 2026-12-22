import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { FilterBar, EMPTY_FILTER, applyFilter, COLORS, Card, SectionTitle, StatBlock, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, todayISO, toNum, downloadCSV, stable} from "../ui.jsx";

const n = toNum;
const UNITS = ["each", "m", "kg", "ton", "m²", "litre", "box", "pack", "set", "sheet", "length"];
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
const q3 = v => (Math.round(v * 1000) / 1000).toLocaleString("en-ZA", { maximumFractionDigits: 3 });

export default function StockModule({ projects, canEdit, onPrint }) {
  const [view, setView] = useState("items");
  const [items, setItems] = useState([]);
  const [moves, setMoves] = useState([]);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState(null);       // item being edited / created
  const [mv, setMv] = useState(null);           // movement form
  const [flt, setFlt] = useState(EMPTY_FILTER);
  const [lowOnly, setLowOnly] = useState(false);
  const [mflt, setMflt] = useState(EMPTY_FILTER);

  async function load() {
    const [a, b] = await Promise.all([
      supabase.from("stock_items").select("*").order("name"),
      supabase.from("stock_moves").select("*").order("move_date", { ascending: false }),
    ]);
    if (a.error || b.error) setMsg("Could not load stock: " + (a.error || b.error).message + " — has the Phase 5 SQL been run?");
    else { setItems(a.data || []); setMoves(b.data || []); }
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  const onHand = useMemo(() => { const m = {}; moves.forEach(x => { m[x.item_id] = (m[x.item_id] || 0) + n(x.qty); }); return m; }, [moves]);
  const rows = items.map(i => ({ ...i, onhand: onHand[i.id] || 0, value: (onHand[i.id] || 0) * n(i.cost), low: n(i.min_qty) > 0 && (onHand[i.id] || 0) <= n(i.min_qty) }));
  const shown = applyFilter(rows, flt, "__d", "category", ["name", "code", "category", "location"]).filter(r => !lowOnly || r.low);
  const totalValue = rows.reduce((s, r) => s + Math.max(0, r.value), 0);
  const lowCount = rows.filter(r => r.low).length;
  const pname = id => projects.find(p => p.id === id)?.name || "";
  const iname = id => items.find(i => i.id === id)?.name || "(deleted item)";

  async function saveItem(it) {
    const row = { code: it.code || "", name: (it.name || "").trim(), category: it.category || "", unit: it.unit || "each", location: it.location || "", min_qty: n(it.min_qty), cost: n(it.cost), notes: it.notes || "" };
    if (!row.name) { setMsg("Enter the item name."); return; }
    const { error } = it.id ? await supabase.from("stock_items").update(row).eq("id", it.id) : await supabase.from("stock_items").insert(row);
    if (error) { setMsg("Save failed: " + error.message); return; }
    setEdit(null); setMsg("Item saved."); load();
  }
  async function removeItem(it) {
    if (!window.confirm(`Delete "${it.name}" and its whole movement history?`)) return;
    const { error } = await supabase.from("stock_items").delete().eq("id", it.id);
    if (error) setMsg("Delete failed: " + error.message); else load();
  }
  async function saveMove() {
    const item = items.find(i => i.id === mv.item_id);
    let q = n(mv.qty);
    if (!item) { setMsg("Choose an item."); return; }
    if (!q) { setMsg("Enter a quantity."); return; }
    const have = onHand[item.id] || 0;
    let signed = mv.kind === "out" ? -Math.abs(q) : mv.kind === "in" ? Math.abs(q) : q;
    if (mv.kind === "out" && have + signed < 0 && !window.confirm(`Only ${q3(have)} ${item.unit} on hand. Take out ${q3(q)} anyway (stock will go negative)?`)) return;
    const uc = mv.kind === "in" ? n(mv.unit_cost) || n(item.cost) : n(item.cost);
    const { error } = await supabase.from("stock_moves").insert({ item_id: item.id, move_date: mv.move_date || todayISO(), kind: mv.kind, qty: signed, unit_cost: uc, project_id: mv.kind === "out" && mv.project_id ? mv.project_id : null, ref: mv.ref || "" });
    if (error) { setMsg("Save failed: " + error.message); return; }
    if (mv.kind === "in" && n(mv.unit_cost) > 0) { // keep a running average cost
      const base = Math.max(0, have);
      const avg = (base * n(item.cost) + Math.abs(q) * n(mv.unit_cost)) / (base + Math.abs(q));
      await supabase.from("stock_items").update({ cost: r2(avg) }).eq("id", item.id);
    }
    setMv(null); setMsg(`${mv.kind === "in" ? "Stock in" : mv.kind === "out" ? "Stock out" : "Adjustment"} recorded.`); load();
  }
  async function delMove(m) {
    if (!window.confirm("Delete this movement? The stock level will change back.")) return;
    await supabase.from("stock_moves").delete().eq("id", m.id); load();
  }
  const exportItems = () => downloadCSV("stock-list.csv", [["Code", "Item", "Category", "Unit", "Location", "On hand", "Minimum", "Avg cost", "Value"], ...rows.map(r => [r.code, r.name, r.category, r.unit, r.location, r.onhand, r.min_qty, r.cost, r2(r.value)])]);
  const printList = () => onPrint({ type: "stockList", payload: { rows: shown.map(r => ({ code: r.code, name: r.name, unit: r.unit, location: r.location, onhand: r.onhand, min: n(r.min_qty), cost: n(r.cost), value: r.value, low: r.low })), total: shown.reduce((s, r) => s + Math.max(0, r.value), 0) } });

  if (loading) return <Card>Loading stock…</Card>;
  const F = stable("stock.jsx:F:79", ({ label, f, type, w = 160, list }) => <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label><input type={type || "text"} step="any" list={list} style={inputStyle} value={edit[f] ?? ""} onChange={e => setEdit({ ...edit, [f]: e.target.value })} /></div>);
  const cats = [...new Set(items.map(i => i.category).filter(Boolean))];
  const tabs = [["items", "Stock items"], ["moves", "Movements"]];
  const mvTitle = { in: "Stock IN (received / purchased)", out: "Stock OUT (issued / used)", adjust: "Stock-take adjustment (+ or −)" };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {tabs.map(([k, l]) => <button key={k} onClick={() => setView(k)} className="ledger-btn" style={{ border: `1px solid ${view === k ? COLORS.brass : COLORS.line}`, background: view === k ? COLORS.brass : COLORS.field, color: view === k ? COLORS.field : COLORS.ink, borderRadius: 999, padding: "7px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>{l}</button>)}
      </div>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 10, padding: "8px 12px", fontSize: 13, display: "flex", justifyContent: "space-between" }}><span>{msg}</span><button onClick={() => setMsg(null)} style={{ border: "none", background: "none", cursor: "pointer", color: COLORS.ink }}>✕</button></div>}

      {mv && (
        <Card>
          <SectionTitle>{mvTitle[mv.kind]}</SectionTitle>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <div style={{ flex: "2 1 260px" }}><Label>Item</Label><select style={inputStyle} value={mv.item_id} onChange={e => setMv({ ...mv, item_id: e.target.value })}><option value="">Select item…</option>{items.map(i => <option key={i.id} value={i.id}>{i.name}{i.code ? ` (${i.code})` : ""} – {q3(onHand[i.id] || 0)} {i.unit}</option>)}</select></div>
            <div style={{ flex: "1 1 110px" }}><Label>{mv.kind === "adjust" ? "Change (+/−)" : "Quantity"}</Label><input inputMode="decimal" style={inputStyle} value={mv.qty} onChange={e => setMv({ ...mv, qty: e.target.value })} /></div>
            {mv.kind === "in" && <div style={{ flex: "1 1 130px" }}><Label>Cost per unit (R)</Label><input inputMode="decimal" style={inputStyle} value={mv.unit_cost} onChange={e => setMv({ ...mv, unit_cost: e.target.value })} /></div>}
            {mv.kind === "out" && <div style={{ flex: "1 1 200px" }}><Label>Used on project</Label><select style={inputStyle} value={mv.project_id} onChange={e => setMv({ ...mv, project_id: e.target.value })}><option value="">— none / general —</option>{projects.map(p => <option key={p.id} value={p.id}>{p.code ? p.code + " – " : ""}{p.name}</option>)}</select></div>}
            <div style={{ flex: "1 1 140px" }}><Label>Date</Label><input type="date" style={inputStyle} value={mv.move_date} onChange={e => setMv({ ...mv, move_date: e.target.value })} /></div>
            <div style={{ flex: "2 1 220px" }}><Label>{mv.kind === "in" ? "Supplier / invoice no." : mv.kind === "out" ? "Collected by / job card" : "Reason"}</Label><input style={inputStyle} value={mv.ref} onChange={e => setMv({ ...mv, ref: e.target.value })} /></div>
          </div>
          <div style={{ height: 12 }} /><div style={{ display: "flex", gap: 8 }}><Button onClick={saveMove}>Save</Button><Button variant="secondary" onClick={() => setMv(null)}>Cancel</Button></div>
        </Card>
      )}

      {view === "items" && (
        <>
          {edit && (
            <Card>
              <SectionTitle>{edit.id ? "Edit item" : "New stock item"}</SectionTitle>
              <datalist id="stk-cats">{cats.map(c => <option key={c} value={c} />)}</datalist>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <F label="Code / part no." f="code" w={120} /><F label="Item name" f="name" w={260} /><F label="Category" f="category" list="stk-cats" />
                <div style={{ flex: "1 1 110px" }}><Label>Unit</Label><select style={inputStyle} value={edit.unit} onChange={e => setEdit({ ...edit, unit: e.target.value })}>{UNITS.map(u => <option key={u}>{u}</option>)}</select></div>
                <F label="Location / shelf" f="location" /><F label="Minimum level (warn at or below)" f="min_qty" type="number" w={190} /><F label="Average cost per unit (R)" f="cost" type="number" w={170} />
              </div>
              <div style={{ height: 10 }} /><Label>Notes</Label><textarea style={{ ...inputStyle, minHeight: 50 }} value={edit.notes ?? ""} onChange={e => setEdit({ ...edit, notes: e.target.value })} />
              <div style={{ height: 12 }} /><div style={{ display: "flex", gap: 8 }}><Button onClick={() => saveItem(edit)}>Save item</Button><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button></div>
            </Card>
          )}
          <Card>
            <div style={{ display: "flex", gap: 28, flexWrap: "wrap", marginBottom: 6 }}>
              <StatBlock label="Items" value={String(items.length)} /><StatBlock label="Stock value" value={fmtMoney(totalValue)} color={COLORS.green} /><StatBlock label="Low / out of stock" value={String(lowCount)} color={lowCount ? COLORS.rust : COLORS.textMute} />
            </div>
          </Card>
          <Card>
            <SectionTitle right={<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {canEdit && <><Button onClick={() => setMv({ kind: "in", item_id: "", qty: "", unit_cost: "", project_id: "", move_date: todayISO(), ref: "" })}>＋ Stock in</Button>
                <Button variant="secondary" onClick={() => setMv({ kind: "out", item_id: "", qty: "", unit_cost: "", project_id: "", move_date: todayISO(), ref: "" })}>− Stock out</Button>
                <Button variant="secondary" onClick={() => setMv({ kind: "adjust", item_id: "", qty: "", unit_cost: "", project_id: "", move_date: todayISO(), ref: "Stock-take" })}>± Adjust</Button>
                <Button variant="secondary" onClick={() => setEdit({ unit: "each", min_qty: 0, cost: 0 })}>+ New item</Button></>}
              <Button variant="secondary" onClick={printList}>Print</Button><Button variant="secondary" onClick={exportItems}>CSV</Button></div>}>Stock items</SectionTitle>
            <FilterBar f={flt} setF={setFlt} names={items.map(i => i.category)} total={items.length} shown={shown.length} clientLabel="category" textPlaceholder="Search item, code, location…" showMonth={false}
              extra={<label style={{ fontSize: 12, display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={lowOnly} onChange={e => setLowOnly(e.target.checked)} /> Low stock only</label>} />
            <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><Th>Code</Th><Th>Item</Th><Th>Category</Th><Th>Location</Th><Th right>On hand</Th><Th right>Min.</Th><Th right>Avg cost</Th><Th right>Value</Th><Th></Th></tr></thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.id}>
                    <Td><span className="ledger-mono">{r.code}</span></Td><Td><b>{r.name}</b></Td><Td>{r.category}</Td><Td>{r.location}</Td>
                    <Td right><span style={{ color: r.low ? COLORS.rust : COLORS.textMain, fontWeight: 700 }}>{q3(r.onhand)}</span> <small style={{ color: COLORS.textMute }}>{r.unit}</small>{r.low && <> <Badge color={COLORS.rust}>{r.onhand <= 0 ? "OUT" : "LOW"}</Badge></>}</Td>
                    <Td right>{n(r.min_qty) ? q3(n(r.min_qty)) : "—"}</Td><Td right>{fmtMoney(r.cost)}</Td><Td right>{fmtMoney(r.value)}</Td>
                    <Td style={{ whiteSpace: "nowrap" }}>{canEdit && <><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => setMv({ kind: "in", item_id: r.id, qty: "", unit_cost: "", project_id: "", move_date: todayISO(), ref: "" })}>In</Button><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => setMv({ kind: "out", item_id: r.id, qty: "", unit_cost: "", project_id: "", move_date: todayISO(), ref: "" })}>Out</Button><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => setEdit(r)}>Edit</Button><Button variant="danger" style={{ padding: "3px 10px" }} onClick={() => removeItem(r)}>✕</Button></>}</Td>
                  </tr>
                ))}
                {!shown.length && <tr><Td><span style={{ color: COLORS.textMute }}>{items.length ? "No items match." : "No stock items yet. Click “+ New item”."}</span></Td></tr>}
              </tbody>
            </table></div>
          </Card>
        </>
      )}

      {view === "moves" && (() => {
        const mrows = moves.map(m => ({ ...m, item: iname(m.item_id), project: pname(m.project_id) }));
        const ms = applyFilter(mrows, mflt, "move_date", "item", ["item", "project", "ref"]);
        return (
          <Card>
            <SectionTitle right={<Button variant="secondary" onClick={() => downloadCSV("stock-movements.csv", [["Date", "Type", "Item", "Qty", "Unit cost", "Value", "Project", "Reference"], ...ms.map(m => [m.move_date, m.kind, m.item, m.qty, m.unit_cost, r2(n(m.qty) * n(m.unit_cost)), m.project, m.ref])])}>CSV</Button>}>Stock movements</SectionTitle>
            <FilterBar f={mflt} setF={setMflt} names={mrows.map(m => m.item)} total={moves.length} shown={ms.length} clientLabel="item" textPlaceholder="Search item, project, reference…" />
            <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><Th>Date</Th><Th>Type</Th><Th>Item</Th><Th right>Qty</Th><Th right>Value</Th><Th>Project</Th><Th>Reference</Th><Th></Th></tr></thead>
              <tbody>{ms.map(m => <tr key={m.id}><Td><span className="ledger-mono">{m.move_date}</span></Td><Td><Badge color={m.kind === "in" ? COLORS.green : m.kind === "out" ? COLORS.rust : COLORS.brass}>{m.kind.toUpperCase()}</Badge></Td><Td>{m.item}</Td><Td right>{n(m.qty) > 0 ? "+" : ""}{q3(n(m.qty))}</Td><Td right>{fmtMoney(Math.abs(n(m.qty) * n(m.unit_cost)))}</Td><Td>{m.project || "—"}</Td><Td>{m.ref}</Td><Td>{canEdit && <Button variant="danger" style={{ padding: "3px 10px" }} onClick={() => delMove(m)}>✕</Button>}</Td></tr>)}
                {!ms.length && <tr><Td><span style={{ color: COLORS.textMute }}>No movements.</span></Td></tr>}</tbody>
            </table></div>
          </Card>
        );
      })()}
    </div>
  );
}

export function StockListDoc({ rows, total }) {
  const c = { padding: "4px 6px", borderBottom: `1px solid ${COLORS.line}`, fontSize: 11 }, r = { ...c, textAlign: "right" };
  return (
    <div>
      <div className="ledger-serif" style={{ fontSize: 22, fontWeight: 700 }}>Stock list</div>
      <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 12 }}>As at {todayISO()}</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr>{["Code", "Item", "Location", "On hand", "Min.", "Value"].map((h, i) => <th key={h} style={{ ...(i > 2 ? r : c), color: COLORS.textMute, textAlign: i > 2 ? "right" : "left" }}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((x, i) => <tr key={i}><td style={c}>{x.code}</td><td style={c}>{x.name}</td><td style={c}>{x.location}</td><td style={{ ...r, fontWeight: x.low ? 700 : 400 }}>{q3(x.onhand)} {x.unit}{x.low ? " ⚠" : ""}</td><td style={r}>{x.min ? q3(x.min) : ""}</td><td style={r}>{fmtMoney(x.value)}</td></tr>)}
          <tr><td style={{ ...c, fontWeight: 700 }} colSpan={5}>TOTAL STOCK VALUE</td><td style={{ ...r, fontWeight: 700 }}>{fmtMoney(total)}</td></tr></tbody>
      </table>
    </div>
  );
}
