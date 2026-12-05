import React, { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { COLORS, Card, SectionTitle, Badge, fmtMoney } from "../ui.jsx";
import { projectFigures } from "./jobcosting.jsx";

const COLS = ["Planned", "Active", "On Hold", "Completed"];
const COL_COLOR = { Planned: COLORS.textMute, Active: COLORS.brass, "On Hold": COLORS.rust, Completed: COLORS.green };

// Dashboard "Project board": projects by status, with live cost and margin when the user may see costs.
export default function ProjectBoard({ projects, quotes, invoices, allowed, setTab }) {
  const [data, setData] = useState(null);
  const showCosts = allowed.includes("jobcosting");
  useEffect(() => {
    if (!showCosts) return;
    (async () => {
      const [a, b, c, d] = await Promise.all([supabase.from("job_costs").select("*"), supabase.from("job_cards").select("*"), supabase.from("stock_moves").select("*"), supabase.from("steel_estimates").select("id,number,secs,galv")]);
      if (!a.error) setData({ costs: a.data || [], jobs: b.data || [], moves: c.data || [], estimates: d.data || [] });
    })().catch(() => {});
  }, [projects.length, showCosts]);
  if (!projects.length) return (
    <Card><SectionTitle>Project board</SectionTitle><div style={{ fontSize: 13, color: COLORS.textMute }}>No projects yet. Create an estimate in Steel Costing and press “Create project from estimate” – it will appear here.</div></Card>
  );
  const ctx = data ? { ...data, quotes, invoices } : null;
  return (
    <Card>
      <SectionTitle sub="Projects come from approved estimates. Click a card to open its costing.">Project board</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 14 }}>
        {COLS.map(col => {
          const list = projects.filter(p => (COLS.includes(p.status) ? p.status : "Active") === col);
          return (
            <div key={col} style={{ background: COLORS.paperDark, borderRadius: 14, padding: 10, minHeight: 90 }}>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "2px 4px 8px" }}><b style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.6, color: COL_COLOR[col] }}>{col}</b><span style={{ fontSize: 12, color: COLORS.textMute }}>{list.length}</span></div>
              {list.map(p => { const f = ctx ? projectFigures(p, ctx) : null; return (
                <div key={p.id} onClick={() => setTab && setTab(showCosts ? "jobcosting" : "projects")} style={{ background: COLORS.paperCard, border: `1px solid ${COLORS.line}`, borderRadius: 10, padding: "9px 11px", marginBottom: 8, cursor: "pointer" }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{p.name}</div>
                  <div style={{ fontSize: 11, color: COLORS.textMute }}>{p.client_name || "No client"}{p.code ? " · " + p.code : ""}</div>
                  {f && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginTop: 6 }}><span>Cost {fmtMoney(f.actual)}</span><b style={{ color: f.profit >= 0 ? COLORS.green : COLORS.rust }}>{isFinite(f.margin) ? f.margin.toFixed(0) + "%" : "—"}</b></div>}
                  {!f && p.budget ? <div style={{ fontSize: 11, marginTop: 6 }}>Budget {fmtMoney(p.budget)}</div> : null}
                  {p.estimate_number && <div style={{ marginTop: 4 }}><Badge color={COLORS.green}>{p.estimate_number}</Badge></div>}
                </div>); })}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
