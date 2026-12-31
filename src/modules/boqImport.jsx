import React, { useState, useMemo } from "react";
import Papa from "papaparse";
import { COLORS, Card, Button, Label, inputStyle } from "../ui.jsx";

// ---- reading ----
export async function readSheets(file) {
  const name = file.name.toLowerCase();
  if (/\.(csv|txt|tsv)$/.test(name)) {
    const text = await file.text();
    const r = Papa.parse(text, { skipEmptyLines: true });
    return [{ name: file.name.replace(/\.\w+$/, ""), rows: r.data }];
  }
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return wb.SheetNames.map(n => ({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: "", raw: true }) })).filter(s => s.rows.length);
}

const str = v => (v == null ? "" : String(v).trim());
const num = v => {
  if (typeof v === "number") return v;
  let s = str(v).replace(/[R\s\u00a0]/g, "");
  if (!s) return 0;
  if (/,\d{1,2}$/.test(s) && !/\.\d/.test(s)) s = s.replace(/\./g, "").replace(",", "."); else s = s.replace(/,/g, "");
  const x = parseFloat(s); return isFinite(x) ? x : 0;
};
const RX = { desc: /desc|particular|work item|^item desc|details|scope/i, unit: /^unit|^uom|^u\/m/i, qty: /^qty|quant/i, rate: /rate|unit price|price/i, amount: /amount|total|value/i, no: /^(item|no\.?|nr\.?|ref|code|clause|#)/i };

export function detectColumns(rows) {
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const cells = rows[i].map(str);
    const map = {};
    cells.forEach((c, j) => {
      if (!c) return;
      if (map.qty == null && RX.qty.test(c)) map.qty = j;
      else if (map.unit == null && RX.unit.test(c)) map.unit = j;
      else if (map.rate == null && RX.rate.test(c) && !/amount/i.test(c)) map.rate = j;
      else if (map.amount == null && RX.amount.test(c)) map.amount = j;
      else if (map.desc == null && RX.desc.test(c)) map.desc = j;
      else if (map.no == null && RX.no.test(c)) map.no = j;
    });
    if (map.desc != null && (map.qty != null || map.unit != null)) return { hdr: i, map, headers: cells };
  }
  return { hdr: -1, map: { no: 0, desc: 1, unit: 2, qty: 3, rate: 4, amount: 5 }, headers: [] };
}

const UNIT_MAP = [[/^(no|nr|ea|each|item|pcs?|pc|number)\.?$/i, "pcs"], [/^m2$|^m²$|^sqm$|^sq\.?m$/i, "m2"], [/^m3$|^m³$|^cum$/i, "m3"], [/^(m|lm|l\.m|mtr|metre|meter)s?\.?$/i, "m"], [/^kg$/i, "kg"], [/^(t|ton|tons|tonne|tonnes)$/i, "t"], [/^(sum|ls|l\/s|lump\s*sum|lot|prov|prov\.? sum|pc sum)$/i, "lot"], [/^set$/i, "set"], [/^(day|days)$/i, "day"], [/^(h|hr|hrs|hour|hours)$/i, "h"], [/^(l|lt|ltr|litre|liter)s?$/i, "l"], [/^box$/i, "box"], [/^pers/i, "pers"]];
export const normUnit = u => { const s = str(u); if (!s) return "pcs"; for (const [rx, v] of UNIT_MAP) if (rx.test(s)) return v; return "pcs"; };

const isUpper = t => { const L = t.replace(/[^A-Za-z]/g, ""); return L.length >= 3 && t.length <= 100 && (L.replace(/[^A-Z]/g, "").length / L.length) >= 0.7; };
export function extractSections(rows, hdr, map, fallbackName) {
  const out = []; let cur = null, note = "";
  const startSec = name => { cur = { name, items: [] }; out.push(cur); };
  const hdrTexts = hdr >= 0 ? new Set(rows[hdr].map(c => str(c).toLowerCase()).filter(Boolean)) : new Set();
  for (let i = hdr + 1; i < rows.length; i++) {
    const r = rows[i];
    const desc = str(r[map.desc]), no = map.no != null ? str(r[map.no]) : "";
    if (!desc && !no) continue;
    if (hdrTexts.size && [...r].filter(c => hdrTexts.has(str(c).toLowerCase())).length >= 2) continue; // repeated header on a new page
    if (/^(sub-?total|total|carried forward|brought forward|c\/f|b\/f|collection|summary|grand total)/i.test(desc)) continue;
    const qty = map.qty != null ? num(r[map.qty]) : 0, rate = map.rate != null ? num(r[map.rate]) : 0;
    const unitRaw = map.unit != null ? str(r[map.unit]) : "";
    const isItem = qty > 0 || (!!unitRaw && !!desc);
    if (isItem) {
      if (!cur) startSec(fallbackName);
      const label = no && !/^\d+$/.test(no) ? no + "  " : "";
      cur.items.push({ desc: label + desc + (note ? `  [${note}]` : ""), unit: normUnit(unitRaw), qty: qty || 1, rate });
      note = "";
    } else if (isUpper(desc) && !/^(section|bill)\s*no/i.test(desc)) {
      // CAPITAL-LETTER heading = new section (a heading right after an empty one replaces it)
      if (cur && !cur.items.length) cur.name = desc; else startSec(desc);
      note = "";
    } else if (cur && cur.items.length && /^[a-z(]/.test(desc) && !no) {
      cur.items[cur.items.length - 1].desc += " " + desc; // continuation of the previous description
    } else if (cur && cur.items.length && desc.length <= 200) {
      note = desc; // a descriptive line that applies to the next item(s), e.g. "Welded beams in single lengths…"
    }
    // long preamble / notes before the first item are ignored
  }
  return out.filter(s => s.items.length);
}

const colName = (headers, j) => `${String.fromCharCode(65 + (j % 26))}${headers[j] ? " – " + headers[j] : ""}`;

export default function BoqImportButton({ onImport, label = "Import tender list / BOQ", disabled }) {
  const [open, setOpen] = useState(false);
  const [sheets, setSheets] = useState([]);
  const [fileName, setFileName] = useState("");
  const [sel, setSel] = useState("0");
  const [err, setErr] = useState("");
  const [over, setOver] = useState(null);

  const sheetList = sel === "all" ? sheets : sheets.slice(+sel, +sel + 1);
  const detected = useMemo(() => sheetList.map(s => ({ s, ...detectColumns(s.rows) })), [sheets, sel]);
  const map = over || (detected[0] ? detected[0].map : {});
  const sections = useMemo(() => {
    const all = [];
    detected.forEach((d, k) => {
      const m = sel === "all" || !over ? d.map : over;
      const secs = extractSections(d.s.rows, d.hdr, m, d.s.name);
      all.push(...(sel === "all" && sheets.length > 1 ? secs.map(x => ({ ...x, name: x.name === d.s.name ? x.name : `${d.s.name} – ${x.name}` })) : secs));
    });
    return all;
  }, [detected, over, sel]);
  const nItems = sections.reduce((a, s) => a + s.items.length, 0);
  const headers = detected[0]?.headers?.length ? detected[0].headers : [];
  const ncols = Math.max(6, ...(detected[0]?.s.rows.slice(0, 40).map(r => r.length) || [0]));

  async function pickFile(e) {
    const f = e.target.files?.[0]; if (!f) return;
    setErr(""); setOver(null);
    try { const sh = await readSheets(f); if (!sh.length) throw new Error("The file is empty."); setSheets(sh); setSel(sh.length > 1 ? "all" : "0"); setFileName(f.name); }
    catch (ex) { setErr("Could not read this file: " + ex.message + ". Use an Excel (.xlsx, .xls) or CSV file."); setSheets([]); }
    e.target.value = "";
  }
  const sel1 = (k, label) => (
    <div style={{ flex: "1 1 130px" }}><Label>{label}</Label>
      <select style={inputStyle} value={map[k] ?? ""} onChange={e => setOver({ ...map, [k]: e.target.value === "" ? undefined : +e.target.value })}>
        <option value="">— none —</option>{Array.from({ length: ncols }, (_, j) => <option key={j} value={j}>{colName(headers, j)}</option>)}
      </select></div>
  );
  if (!open) return <Button variant="secondary" disabled={disabled} onClick={() => setOpen(true)}>{label}</Button>;
  return (
    <div style={{ flexBasis: "100%", width: "100%" }}><Card>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>Import a tender list / bill of quantities</div>
      <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 8 }}>Choose an Excel or CSV file. Headings become sections; rows with a quantity become items. Rates that are blank stay at 0 so you can price them afterwards. Check the preview, then click Import.</div>
      <input type="file" accept=".xlsx,.xls,.csv,.txt,.tsv" onChange={pickFile} />
      {err && <div style={{ color: COLORS.rust, marginTop: 6, fontSize: 13 }}>{err}</div>}
      {sheets.length > 0 && (
        <div style={{ marginTop: 10 }}>
          {sheets.length > 1 && <div style={{ maxWidth: 320, marginBottom: 8 }}><Label>Sheet</Label><select style={inputStyle} value={sel} onChange={e => { setSel(e.target.value); setOver(null); }}><option value="all">All sheets ({sheets.length})</option>{sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}</select></div>}
          {sel !== "all" && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>{sel1("no", "Item no.")}{sel1("desc", "Description")}{sel1("unit", "Unit")}{sel1("qty", "Quantity")}{sel1("rate", "Rate")}</div>}
          <div style={{ fontSize: 13, marginBottom: 6 }}><b>{sections.length}</b> sections · <b>{nItems}</b> items found in {fileName}</div>
          <div style={{ maxHeight: 260, overflow: "auto", border: `1px solid ${COLORS.line}`, borderRadius: 8 }}>
            {sections.map((s, i) => (
              <div key={i} style={{ padding: "6px 10px", borderBottom: `1px solid ${COLORS.line}`, fontSize: 12 }}>
                <b>{s.name}</b> <span style={{ color: COLORS.textMute }}>({s.items.length} items)</span>
                {s.items.slice(0, 3).map((it, k) => <div key={k} style={{ color: COLORS.textMute, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.qty} {it.unit} · {it.desc} {it.rate ? `· R${it.rate}` : ""}</div>)}
              </div>
            ))}
            {!sections.length && <div style={{ padding: 10, fontSize: 13 }}>Nothing found. Try changing the column choices above.</div>}
          </div>
        </div>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <Button disabled={!sections.length} onClick={() => { onImport(sections, fileName); setOpen(false); setSheets([]); setOver(null); }}>Import {nItems ? `${nItems} items` : ""}</Button>
        <Button variant="secondary" onClick={() => { setOpen(false); setSheets([]); setOver(null); }}>Cancel</Button>
      </div>
    </Card></div>
  );
}
