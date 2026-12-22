import React from "react";

// Shared UI primitives and helpers (extracted from FinanceLedger so every module can use them)
export const COLORS = {
  ink: "var(--c-ink)",
  inkSoft: "var(--c-inkSoft)",
  paper: "var(--c-paper)",
  paperDark: "var(--c-paperDark)",
  paperCard: "var(--c-paperCard)",
  line: "var(--c-line)",
  brass: "var(--c-brass)",
  brassSoft: "var(--c-brassSoft)",
  lime: "var(--c-lime)",
  green: "var(--c-green)",
  greenSoft: "var(--c-greenSoft)",
  rust: "var(--c-rust)",
  rustSoft: "var(--c-rustSoft)",
  textMain: "var(--c-textMain)",
  textMute: "var(--c-textMute)",
  field: "var(--c-field)",
  btnText: "var(--c-btnText)",
  onAccent: "var(--c-onAccent)",
  warnSoft: "var(--c-warnSoft)",
  warn: "var(--c-warn)",
};

// ---- Light / dark theme: colours are CSS variables; the choice is remembered in this browser ----
const THEME_CSS = `:root{--c-ink:#1D2331;--c-inkSoft:#31452C;--c-paper:#F7F8F1;--c-paperDark:#E9F2DD;--c-paperCard:#FFFEFA;--c-line:#D5D8C8;--c-brass:#3F6B2D;--c-brassSoft:#5E675A;--c-lime:#D7F16B;--c-green:#2F6F4F;--c-greenSoft:#E1EFD2;--c-rust:#9A3B22;--c-rustSoft:#FBE6E1;--c-textMain:#20271E;--c-textMute:#5A6457;--c-field:#FFFFFF;--c-btnText:#1D2331;--c-onAccent:#FFFFFF;--c-warnSoft:#EFE3CB;--c-warn:#6F5210;color-scheme:light}\n:root[data-theme="dark"]{--c-ink:#EAF1FB;--c-inkSoft:#C6D4E8;--c-paper:#0E1A2B;--c-paperDark:#1A2D47;--c-paperCard:#15253B;--c-line:#2C4262;--c-brass:#7DB8FF;--c-brassSoft:#A4B6CE;--c-lime:#4DA3FF;--c-green:#5EDDB0;--c-greenSoft:#14393A;--c-rust:#FF9B85;--c-rustSoft:#402633;--c-textMain:#E8EEF8;--c-textMute:#A3B3C9;--c-field:#0B1524;--c-btnText:#06121F;--c-onAccent:#06121F;--c-warnSoft:#3D3420;--c-warn:#F6CB6E;color-scheme:dark}\n@media print{:root,:root[data-theme="dark"]{--c-ink:#1D2331;--c-inkSoft:#31452C;--c-paper:#F7F8F1;--c-paperDark:#E9F2DD;--c-paperCard:#FFFEFA;--c-line:#D5D8C8;--c-brass:#3F6B2D;--c-brassSoft:#5E675A;--c-lime:#D7F16B;--c-green:#2F6F4F;--c-greenSoft:#E1EFD2;--c-rust:#9A3B22;--c-rustSoft:#FBE6E1;--c-textMain:#20271E;--c-textMute:#5A6457;--c-field:#FFFFFF;--c-btnText:#1D2331;--c-onAccent:#FFFFFF;--c-warnSoft:#EFE3CB;--c-warn:#6F5210;color-scheme:light}}\n#pdf-area{--c-ink:#1D2331;--c-inkSoft:#31452C;--c-paper:#F7F8F1;--c-paperDark:#E9F2DD;--c-paperCard:#FFFEFA;--c-line:#D5D8C8;--c-brass:#3F6B2D;--c-brassSoft:#5E675A;--c-lime:#D7F16B;--c-green:#2F6F4F;--c-greenSoft:#E1EFD2;--c-rust:#9A3B22;--c-rustSoft:#FBE6E1;--c-textMain:#20271E;--c-textMute:#5A6457;--c-field:#FFFFFF;--c-btnText:#1D2331;--c-onAccent:#FFFFFF;--c-warnSoft:#EFE3CB;--c-warn:#6F5210;color-scheme:light}\nbody{background:var(--c-paper)}\nselect,input,textarea{color-scheme:inherit}\n:root[data-theme="dark"] ::selection{background:#2F5E99;color:#fff}\n:root[data-theme="dark"] table.ledger-table tbody tr:hover{background:#1A2D47}`;
export function getTheme() { try { return localStorage.getItem("ledger-theme") === "dark" ? "dark" : "light"; } catch { return "light"; } }
export function setTheme(t) {
  try { localStorage.setItem("ledger-theme", t); } catch {}
  if (typeof document !== "undefined") document.documentElement.setAttribute("data-theme", t);
}
if (typeof document !== "undefined" && !document.getElementById("ledger-theme-css")) {
  const st = document.createElement("style"); st.id = "ledger-theme-css"; st.textContent = THEME_CSS; document.head.appendChild(st);
  document.documentElement.setAttribute("data-theme", getTheme());
}


export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function fmtMoney(n) {
  const v = Number(n) || 0;
  const sign = v < 0 ? "-" : "";
  return sign + "R" + Math.abs(v).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function Card({ children, style }) {
  return (
    <div style={{ background: COLORS.paperCard, border: `1px solid ${COLORS.line}`, borderRadius: 18, padding: 22, boxShadow: "0 1px 2px rgba(32,39,30,0.04)", ...style }}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, sub, right }) {
  return (
    <div style={{ marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
      <div>
        <div className="ledger-serif" style={{ fontSize: 20, fontWeight: 600 }}>{children}</div>
        {sub && <div style={{ fontSize: 13, color: COLORS.textMute, marginTop: 2 }}>{sub}</div>}
      </div>
      {right}
    </div>
  );
}

export function StatBlock({ label, value, color }) {
  return (
    <div style={{ flex: "1 1 160px" }}>
      <div className="ledger-mono" style={{ fontSize: 12, color: COLORS.textMute, textTransform: "uppercase", letterSpacing: 0.6 }}>{label}</div>
      <div className="ledger-serif" style={{ fontSize: 28, fontWeight: 700, color: color || COLORS.textMain, display: "inline-block", paddingBottom: 3, marginTop: 4 }}>
        {value}
      </div>
    </div>
  );
}

export function Button({ children, onClick, variant = "primary", type = "button", style, ...rest }) {
  const bg = variant === "primary" ? COLORS.lime : COLORS.field;
  const color = variant === "primary" ? COLORS.btnText : variant === "danger" ? COLORS.rust : COLORS.ink;
  const border = variant === "primary" ? "none" : `1px solid ${variant === "danger" ? COLORS.rust : COLORS.line}`;
  return (
    <button
      type={type} {...rest}
      className="ledger-btn"
      onClick={onClick}
      style={{
        background: bg, color, border, borderRadius: 999, padding: "9px 18px",
        fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "'DM Sans', 'Inter', sans-serif",
        ...style,
      }}
    >
      {children}
    </button>
  );
}

export function Label({ children }) {
  return <div className="ledger-mono" style={{ fontSize: 11, color: COLORS.textMute, marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.5 }}>{children}</div>;
}

export const inputStyle = {
  border: `1px solid ${COLORS.line}`,
  borderRadius: 10,
  padding: "9px 12px",
  fontSize: 13,
  fontFamily: "'DM Sans', 'Inter', sans-serif",
  background: COLORS.field,
  color: COLORS.textMain,
  width: "100%",
  boxSizing: "border-box",
};

export function fmtQty(n, d = 2) {
  return (Number(n) || 0).toLocaleString("en-ZA", { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function Field({ label, children, style }) {
  return <div style={style}><Label>{label}</Label>{children}</div>;
}

export function Badge({ children, color }) {
  return <span className="ledger-mono" style={{ fontSize: 11, padding: "2px 8px", borderRadius: 10, background: `color-mix(in srgb, ${color || COLORS.textMute} 16%, transparent)`, color: color || COLORS.textMute, fontWeight: 600 }}>{children}</span>;
}

export function Th({ children, right }) {
  return <th className="ledger-mono" style={{ textAlign: right ? "right" : "left", fontSize: 11, color: COLORS.textMute, textTransform: "uppercase", letterSpacing: 0.5, padding: "8px 6px", borderBottom: `1px solid ${COLORS.line}`, whiteSpace: "nowrap" }}>{children}</th>;
}

export function Td({ children, right, style }) {
  return <td className={right ? "ledger-mono" : ""} style={{ textAlign: right ? "right" : "left", padding: "7px 6px", borderBottom: `1px solid ${COLORS.line}`, fontSize: 13, verticalAlign: "middle", ...style }}>{children}</td>;
}

export function downloadCSV(filename, rows) {
  const esc = v => { const s = String(v ?? ""); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csv = rows.map(r => r.map(esc).join(",")).join("\n");
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Parse what the user typed: accepts "0.5", "0,5", "1 250,50" (comma or dot as the decimal mark)
// "INSTALLATION OF MOTOR. TESTING AND COMMISSIONING." -> "Installation of motor. Testing and commissioning."
// Only text that is mostly capitals is changed; normal text is left exactly as typed.
const KEEP_CAPS = ["VAT", "SANS", "PVC", "HDPE", "CNC", "MIG", "TIG", "ATM", "SARS", "UPN", "UPE", "RHS", "SHS", "CHS", "IPE", "HEA", "HEB", "DC", "AC", "LED", "UK", "SA", "DIMEM"];
export function sentenceCase(text) {
  const t = String(text ?? "");
  const letters = t.replace(/[^A-Za-z]/g, "");
  if (letters.length < 4 || letters.replace(/[^A-Z]/g, "").length / letters.length < 0.6) return t;
  let out = t.toLowerCase().replace(/(^|[.!?:]\s+|\n\s*)([a-z])/g, (m, a, b) => a + b.toUpperCase());
  out = out.replace(/\b([a-z]+)\b/g, w => (KEEP_CAPS.includes(w.toUpperCase()) ? w.toUpperCase() : w));
  return out.replace(/^([a-z])/, c => c.toUpperCase());
}

export function toNum(v) {
  if (typeof v === "number") return isFinite(v) ? v : 0;
  const s = String(v ?? "").replace(/\s/g, "").replace(",", ".");
  const n = parseFloat(s);
  return isFinite(n) ? n : 0;
}
// Show a quantity the way it was typed, without trailing noise (0.5, 0.75, 2)
export function fmtQtyShown(v) {
  const n = toNum(v);
  return String(Math.round(n * 10000) / 10000);
}

// ---- Search / filter bar for lists: free text + one client + one month ----
export const EMPTY_FILTER = { text: "", client: "", month: "" };
export function applyFilter(list, f, dateKey, clientKey, textKeys) {
  const q = (f.text || "").trim().toLowerCase();
  return list.filter(r => {
    if (f.client && String(r[clientKey] || "") !== f.client) return false;
    if (f.month && String(r[dateKey] || "").slice(0, 7) !== f.month) return false;
    if (q && !textKeys.some(k => String(r[k] || "").toLowerCase().includes(q))) return false;
    return true;
  });
}
export function FilterBar({ f, setF, names, total, shown, clientLabel = "Client", textPlaceholder = "Search…", extra, showMonth = true }) {
  const uniq = [...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const active = f.text || f.client || (showMonth && f.month);
  const box = { ...inputStyle, width: "auto", padding: "7px 10px" };
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", margin: "4px 0 14px" }}>
      <input type="search" placeholder={textPlaceholder} value={f.text} onChange={e => setF({ ...f, text: e.target.value })} style={{ ...box, minWidth: 190 }} />
      <select value={f.client} onChange={e => setF({ ...f, client: e.target.value })} style={{ ...box, maxWidth: 230 }}>
        <option value="">All {clientLabel.toLowerCase()}s</option>
        {uniq.map(n => <option key={n} value={n}>{n}</option>)}
      </select>
      {showMonth && <input type="month" value={f.month} onChange={e => setF({ ...f, month: e.target.value })} style={box} title="Show only this month" />}
      {extra}
      {active && <Button variant="secondary" style={{ padding: "6px 14px" }} onClick={() => setF(EMPTY_FILTER)}>Clear</Button>}
      <span style={{ fontSize: 12, color: COLORS.textMute }}>{shown} of {total}</span>
    </div>
  );
}

// Inline helper components (like a field wrapper defined inside a form) get a NEW identity on every render, which makes React
// rebuild their inputs and drops the cursor after each letter typed. stable() keeps one identity per call site while always
// running the latest version of the function, so typing is not interrupted.
const _stable = {};
export function stable(id, impl) {
  const e = _stable[id] || (_stable[id] = { impl, Comp: props => _stable[id].impl(props) });
  e.impl = impl; return e.Comp;
}
