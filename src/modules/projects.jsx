import React, { useState } from "react";
import { supabase } from "../supabaseClient";
import { COLORS, Card, SectionTitle, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, stable} from "../ui.jsx";

const STATUSES = ["Planned", "Active", "On Hold", "Completed", "Cancelled"];
const STATUS_COLOR = { Planned: COLORS.textMute, Active: COLORS.brass, "On Hold": COLORS.rust, Completed: COLORS.green, Cancelled: COLORS.textMute };

// Shared project register: every other module (steel estimates, contractors, later stock/HR/workshop) links to these.
export default function ProjectsModule({ projects, reload, canEdit = true }) {
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState(null);

  async function save(p) {
    const row = { code: p.code || "", name: (p.name || "").trim(), client_name: p.client_name || "", status: p.status, start_date: p.start_date || null, end_date: p.end_date || null, budget: Number(p.budget) || 0, notes: p.notes || "" };
    if (!row.name) { setMsg("Enter a project name."); return; }
    const { error } = p.id ? await supabase.from("projects").update(row).eq("id", p.id) : await supabase.from("projects").insert(row);
    if (error) { setMsg("Save failed: " + error.message); return; }
    setEdit(null); setMsg("Project saved."); reload();
  }
  async function remove(p) {
    if (!window.confirm(`Delete project "${p.name}"? Estimates and contracts linked to it are kept but unlinked.`)) return;
    const { error } = await supabase.from("projects").delete().eq("id", p.id);
    if (error) setMsg("Delete failed: " + error.message); else reload();
  }
  const F = stable("projects.jsx:F:25", ({ label, f, type, w = 180 }) => <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label><input type={type || "text"} step="any" style={inputStyle} value={edit[f] ?? ""} onChange={e => setEdit({ ...edit, [f]: e.target.value })} /></div>);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 6, padding: "8px 12px", fontSize: 13, display: "flex", justifyContent: "space-between" }}><span>{msg}</span><button onClick={() => setMsg(null)} style={{ border: 0, background: "none", cursor: "pointer" }}>✕</button></div>}
      {edit && (
        <Card>
          <SectionTitle>{edit.id ? "Edit project" : "New project"}</SectionTitle>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <F label="Project code" f="code" w={120} /><F label="Project name" f="name" w={260} /><F label="Client" f="client_name" />
            <div style={{ flex: "1 1 140px" }}><Label>Status</Label><select style={inputStyle} value={edit.status} onChange={e => setEdit({ ...edit, status: e.target.value })}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select></div>
            <F label="Start date" f="start_date" type="date" w={150} /><F label="End date" f="end_date" type="date" w={150} /><F label="Budget (R)" f="budget" type="number" w={140} />
          </div>
          <div style={{ height: 10 }} /><Label>Notes</Label>
          <textarea style={{ ...inputStyle, minHeight: 60 }} value={edit.notes ?? ""} onChange={e => setEdit({ ...edit, notes: e.target.value })} />
          <div style={{ height: 12 }} /><div style={{ display: "flex", gap: 8 }}><Button onClick={() => save(edit)}>Save project</Button><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button></div>
        </Card>
      )}
      <Card>
        <SectionTitle sub="Projects are created from an approved estimate (Steel Costing → Create project). Here you follow them and update their status and dates.">Projects</SectionTitle>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><Th>Code</Th><Th>Project</Th><Th>Client</Th><Th>Status</Th><Th>Dates</Th><Th right>Budget</Th><Th>From estimate</Th><Th></Th></tr></thead>
            <tbody>
              {projects.map(p => (
                <tr key={p.id}>
                  <Td><span className="ledger-mono">{p.code}</span></Td><Td><b>{p.name}</b>{p.notes && <><br /><small style={{ color: COLORS.textMute }}>{p.notes}</small></>}</Td><Td>{p.client_name}</Td>
                  <Td><Badge color={STATUS_COLOR[p.status]}>{p.status}</Badge></Td><Td><small>{p.start_date || "—"} → {p.end_date || "—"}</small></Td><Td right>{p.budget ? fmtMoney(p.budget) : "—"}</Td><Td>{p.estimate_number ? <Badge color={COLORS.green}>{p.estimate_number}</Badge> : <span style={{ color: COLORS.textMute }}>—</span>}</Td>
                  <Td style={{ whiteSpace: "nowrap" }}>{canEdit && <><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 6 }} onClick={() => setEdit({ ...p })}>Edit</Button><Button variant="danger" style={{ padding: "3px 10px" }} onClick={() => remove(p)}>✕</Button></>}</Td>
                </tr>
              ))}
              {!projects.length && <tr><Td><span style={{ color: COLORS.textMute }}>No projects yet. Create an estimate in Steel Costing and press “Create project”.</span></Td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
