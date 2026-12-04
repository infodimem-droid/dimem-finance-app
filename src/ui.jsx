import React from "react";

// Shared UI primitives and helpers (extracted from FinanceLedger so every module can use them)
export const COLORS = {
  ink: "#1D2331",
  inkSoft: "#31452C",
  paper: "#F7F8F1",
  paperDark: "#E9F2DD",
  paperCard: "#FFFEFA",
  line: "#E4E5D9",
  brass: "#4E7A3A",        // main green accent (links, active chips)
  brassSoft: "#7C8376",
  lime: "#D7F16B",         // primary button
  green: "#3F7A5C",
  greenSoft: "#E9F2DD",
  rust: "#A6472D",
  rustSoft: "#FBE6E1",
  textMain: "#20271E",
  textMute: "#7C8376",
};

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

export function Button({ children, onClick, variant = "primary", type = "button", style }) {
  const bg = variant === "primary" ? COLORS.lime : "#fff";
  const color = variant === "primary" ? COLORS.ink : variant === "danger" ? COLORS.rust : COLORS.ink;
  const border = variant === "primary" ? "none" : `1px solid ${variant === "danger" ? COLORS.rust : COLORS.line}`;
  return (
    <button
      type={type}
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
  background: "#fff",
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
  return <span className="ledger-mono" style={{ fontSize: 11, padding: "2px 8px", borderRadius: 10, background: (color || COLORS.textMute) + "22", color: color || COLORS.textMute, fontWeight: 600 }}>{children}</span>;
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
