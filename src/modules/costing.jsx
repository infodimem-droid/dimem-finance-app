import React, { useState } from "react";
import { COLORS } from "../ui.jsx";

const SUBS = [
  { id: "steel", label: "Steel", need: "steel" },
  { id: "prefab", label: "Prefab", need: "prefab" },
  { id: "construction", label: "Construction", need: "prefab" },
  { id: "electrical", label: "Electrical", need: "prefab" },
  { id: "mechanical", label: "Mechanical", need: "prefab" },
  { id: "hvac", label: "Air con & Refrigeration", need: "prefab" },
  { id: "actuals", label: "Actual job costs", need: "jobcosting" },
];
const pill = on => ({ border: `1px solid ${on ? COLORS.brass : COLORS.line}`, background: on ? COLORS.brass : "transparent", color: on ? COLORS.onAccent : COLORS.ink, borderRadius: 18, padding: "7px 18px", fontSize: 14, fontWeight: 700, cursor: "pointer" });

// One place for all estimating: Steel, Prefab, Construction, Electrical, Mechanical, plus the actual job costs.
export default function CostingHub({ allowed, sub, setSub, render }) {
  const subs = SUBS.filter(s => allowed.includes(s.need));
  const cur = subs.find(s => s.id === sub) || subs[0];
  if (!cur) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <div className="ledger-serif" style={{ fontSize: 22, fontWeight: 700 }}>Project costing – estimation worksheets</div>
        <div style={{ fontSize: 13, color: COLORS.textMute, margin: "2px 0 10px" }}>Choose the type of work. Each worksheet can import a tender list / BOQ, and send the finished estimate to a project and a quotation.</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {subs.map(s => <button key={s.id} className="ledger-btn" onClick={() => setSub(s.id)} style={pill(s.id === cur.id)}>{s.label}</button>)}
        </div>
      </div>
      <div key={cur.id}>{render(cur.id)}</div>
    </div>
  );
}
