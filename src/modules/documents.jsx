import React, { useState, useEffect, useRef } from "react";
import { supabase } from "../supabaseClient";
import { FilterBar, EMPTY_FILTER, applyFilter, COLORS, Card, SectionTitle, Button, Label, Badge, Th, Td, inputStyle, uid } from "../ui.jsx";

const CATS = ["Drawing", "Contract", "Certificate", "Quotation / Tender", "Invoice / Receipt", "Photo", "Safety / Compliance", "HR", "Other"];
const MAX = 10 * 1024 * 1024;
const size = b => (b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB");

export default function DocumentsModule({ projects, userEmail, canEdit }) {
  const [docs, setDocs] = useState([]);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [flt, setFlt] = useState(EMPTY_FILTER);
  const [catF, setCatF] = useState("");
  const [meta, setMeta] = useState({ category: "Drawing", project_id: "", client_name: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  async function load() {
    const { data, error } = await supabase.from("documents").select("*").order("created_at", { ascending: false });
    if (error) setMsg("Could not load documents: " + error.message + " — has the Phase 6 SQL been run?"); else setDocs(data || []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);
  const pname = id => projects.find(p => p.id === id)?.name || "";
  const rows = docs.map(d => ({ ...d, project: pname(d.project_id), month: String(d.created_at || "").slice(0, 7), day: String(d.created_at || "").slice(0, 10) }));
  const shown = applyFilter(rows, flt, "day", "client_name", ["name", "project", "client_name", "notes", "category"]).filter(d => !catF || d.category === catF);

  async function upload(files) {
    if (!files.length) return;
    setBusy(true); let ok = 0;
    for (const file of files) {
      if (file.size > MAX) { setMsg(`${file.name} is bigger than 10 MB and was skipped.`); continue; }
      const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, "_");
      const path = `${new Date().getFullYear()}/${uid()}-${safe}`;
      const up = await supabase.storage.from("documents").upload(path, file, { contentType: file.type || "application/octet-stream" });
      if (up.error) { setMsg("Upload failed: " + up.error.message + " — has the Phase 6 SQL been run?"); continue; }
      const ins = await supabase.from("documents").insert({ name: file.name, category: meta.category, project_id: meta.project_id || null, client_name: meta.client_name, notes: meta.notes, path, size: file.size, mime: file.type || "", uploaded_by: userEmail || "" });
      if (ins.error) { setMsg("Saving the record failed: " + ins.error.message); await supabase.storage.from("documents").remove([path]); continue; }
      ok++;
    }
    if (fileRef.current) fileRef.current.value = "";
    setBusy(false); if (ok) setMsg(`${ok} file(s) uploaded.`); load();
  }
  async function open(d) {
    const { data, error } = await supabase.storage.from("documents").createSignedUrl(d.path, 120);
    if (error || !data?.signedUrl) { setMsg("Could not open the file: " + (error?.message || "unknown")); return; }
    window.open(data.signedUrl, "_blank", "noopener");
  }
  async function remove(d) {
    if (!window.confirm(`Delete "${d.name}" permanently?`)) return;
    await supabase.storage.from("documents").remove([d.path]);
    await supabase.from("documents").delete().eq("id", d.id); load();
  }
  if (loading) return <Card>Loading documents…</Card>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 10, padding: "8px 12px", fontSize: 13, display: "flex", justifyContent: "space-between" }}><span>{msg}</span><button onClick={() => setMsg(null)} style={{ border: "none", background: "none", cursor: "pointer", color: COLORS.ink }}>✕</button></div>}
      {canEdit && (
        <Card>
          <SectionTitle sub="Choose what the file is and which project / client it belongs to, then pick the file(s). Max 10 MB each.">Upload documents</SectionTitle>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 170px" }}><Label>Type</Label><select style={inputStyle} value={meta.category} onChange={e => setMeta({ ...meta, category: e.target.value })}>{CATS.map(c => <option key={c}>{c}</option>)}</select></div>
            <div style={{ flex: "1 1 220px" }}><Label>Project</Label><select style={inputStyle} value={meta.project_id} onChange={e => setMeta({ ...meta, project_id: e.target.value })}><option value="">— none —</option>{projects.map(p => <option key={p.id} value={p.id}>{p.code ? p.code + " – " : ""}{p.name}</option>)}</select></div>
            <div style={{ flex: "1 1 200px" }}><Label>Client</Label><input style={inputStyle} value={meta.client_name} onChange={e => setMeta({ ...meta, client_name: e.target.value })} /></div>
            <div style={{ flex: "2 1 260px" }}><Label>Notes</Label><input style={inputStyle} value={meta.notes} onChange={e => setMeta({ ...meta, notes: e.target.value })} /></div>
          </div>
          <div style={{ height: 12 }} />
          <input ref={fileRef} type="file" multiple disabled={busy} onChange={e => upload([...e.target.files])} style={{ fontSize: 13 }} />
          {busy && <span style={{ marginLeft: 10, fontSize: 12, color: COLORS.textMute }}>Uploading…</span>}
        </Card>
      )}
      <Card>
        <SectionTitle>Documents ({docs.length})</SectionTitle>
        <FilterBar f={flt} setF={setFlt} names={docs.map(d => d.client_name)} total={docs.length} shown={shown.length} textPlaceholder="Search name, project, notes…"
          extra={<select value={catF} onChange={e => setCatF(e.target.value)} style={{ ...inputStyle, width: "auto", padding: "7px 10px" }}><option value="">All types</option>{CATS.map(c => <option key={c}>{c}</option>)}</select>} />
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><Th>File</Th><Th>Type</Th><Th>Project</Th><Th>Client</Th><Th>Uploaded</Th><Th right>Size</Th><Th></Th></tr></thead>
          <tbody>
            {shown.map(d => <tr key={d.id}><Td><a href="#o" onClick={e => { e.preventDefault(); open(d); }} style={{ color: COLORS.brass, fontWeight: 600 }}>{d.name}</a>{d.notes && <><br /><small style={{ color: COLORS.textMute }}>{d.notes}</small></>}</Td><Td><Badge>{d.category}</Badge></Td><Td>{d.project || "—"}</Td><Td>{d.client_name || "—"}</Td><Td><span className="ledger-mono">{d.day}</span><br /><small style={{ color: COLORS.textMute }}>{d.uploaded_by}</small></Td><Td right>{size(Number(d.size) || 0)}</Td>
              <Td style={{ whiteSpace: "nowrap" }}><Button variant="secondary" style={{ padding: "3px 12px", marginRight: 4 }} onClick={() => open(d)}>Open</Button>{canEdit && <Button variant="danger" style={{ padding: "3px 10px" }} onClick={() => remove(d)}>✕</Button>}</Td></tr>)}
            {!shown.length && <tr><Td><span style={{ color: COLORS.textMute }}>{docs.length ? "No documents match." : "No documents yet."}</span></Td></tr>}
          </tbody>
        </table></div>
      </Card>
    </div>
  );
}
