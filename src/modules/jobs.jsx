import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { FilterBar, EMPTY_FILTER, applyFilter, COLORS, Card, SectionTitle, StatBlock, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, todayISO, toNum, uid, downloadCSV, stable} from "../ui.jsx";

const n = toNum;
const STATUSES = ["Open", "In progress", "Waiting", "Done", "Invoiced"];
const PRIORITIES = ["Low", "Normal", "High", "Urgent"];
const SC = { Open: COLORS.textMute, "In progress": COLORS.brass, Waiting: COLORS.rust, Done: COLORS.green, Invoiced: COLORS.green };
const PC = { Low: COLORS.textMute, Normal: COLORS.textMute, High: COLORS.brass, Urgent: COLORS.rust };
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;
const q3 = v => (Math.round(v * 1000) / 1000).toLocaleString("en-ZA", { maximumFractionDigits: 3 });
const nextNumber = list => { const p = `JC${new Date().getFullYear()}-`; let m = 0; list.forEach(j => { if (j.number?.startsWith(p)) m = Math.max(m, parseInt(j.number.slice(p.length), 10) || 0); }); return p + String(m + 1).padStart(3, "0"); };

// Makes the job card for an invoice (called automatically when an invoice is created, or from the "missing job cards" button).
export async function createJobCardForInvoice(inv, savedId, quotes) {
  const { data } = await supabase.from("job_cards").select("number");
  const number = nextNumber(data || []);
  const q = (quotes || []).find(x => x.reference && x.reference === inv.quoteRef);
  const lines = (inv.items || []).filter(i => (i.type || "item") === "item" && i.description).map(i => `• ${i.description}${i.quantity ? ` (${i.quantity}${i.unit ? " " + i.unit : ""})` : ""}`);
  const row = { number, title: inv.project || `Job for ${inv.client}`, client_name: inv.client || "", project_id: inv.projectId || null, status: "Open", priority: "Normal", due_date: null, assigned_to: "", quoted: Number(inv.amount) || 0, labour_rate: 0, description: lines.join("\n"), quote_id: q?.id || null, quote_ref: inv.quoteRef || "", invoice_id: savedId || null, invoice_ref: inv.reference || "", auto_created: true };
  const r = await supabase.from("job_cards").insert(row);
  return r.error ? null : number;
}

export function jobFigures(job, moves) {
  const mats = moves.filter(m => m.job_id === job.id);
  const matCost = mats.reduce((s, m) => s + -n(m.qty) * n(m.unit_cost), 0);
  const hrs = (job.hours || []).reduce((s, h) => s + n(h.hours), 0);
  const lab = hrs * n(job.labour_rate);
  const cost = matCost + lab;
  return { mats, matCost, hrs, lab, cost, margin: n(job.quoted) - cost };
}

export default function JobsModule({ projects, quotes = [], invoices = [], canEdit, onPrint, onSend, canUseStock }) {
  const [jobs, setJobs] = useState([]);
  const [items, setItems] = useState([]);
  const [moves, setMoves] = useState([]);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [flt, setFlt] = useState(EMPTY_FILTER);
  const [stF, setStF] = useState("");

  async function load() {
    const a = await supabase.from("job_cards").select("*").order("created_at", { ascending: false });
    if (a.error) { setMsg("Could not load job cards: " + a.error.message + " — has the Phase 6 SQL been run?"); setLoading(false); return; }
    setJobs(a.data || []);
    const b = await supabase.from("stock_items").select("*").order("name");
    const c = await supabase.from("stock_moves").select("*");
    setItems(b.data || []); setMoves(c.data || []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  const pname = id => projects.find(p => p.id === id)?.name || "";
  const today = todayISO();
  const rows = jobs.map(j => ({ ...j, project: pname(j.project_id), late: j.due_date && j.due_date < today && !["Done", "Invoiced"].includes(j.status) }));
  const shown = applyFilter(rows, flt, "due_date", "client_name", ["number", "title", "client_name", "assigned_to", "project"]).filter(j => !stF || j.status === stF);
  const open = jobs.find(j => j.id === openId);

  async function save(j) {
    const row = { title: (j.title || "").trim(), client_name: j.client_name || "", project_id: j.project_id || null, status: j.status || "Open", priority: j.priority || "Normal", due_date: j.due_date || null, assigned_to: j.assigned_to || "", quote_id: j.quote_id || null, quote_ref: j.quote_ref || "", invoice_id: j.invoice_id || null, invoice_ref: j.invoice_ref || "", quoted: n(j.quoted), labour_rate: n(j.labour_rate), description: j.description || "", completed_date: ["Done", "Invoiced"].includes(j.status) ? (j.completed_date || today) : null };
    if (!row.title) { setMsg("Enter the job title."); return; }
    const { error } = j.id ? await supabase.from("job_cards").update(row).eq("id", j.id) : await supabase.from("job_cards").insert({ ...row, number: nextNumber(jobs) });
    if (error) { setMsg("Save failed: " + error.message); return; }
    setEdit(null); setMsg("Job card saved."); load();
  }
  async function makeMissing() {
    const have = new Set(jobs.map(j => j.invoice_id).filter(Boolean));
    const missing = invoices.filter(i => !have.has(i.id) && !jobs.some(j => j.invoice_ref && j.invoice_ref === i.reference));
    if (!missing.length) { setMsg("Every invoice already has a job card."); return; }
    if (!window.confirm(`Create ${missing.length} job card(s) for invoices that have none? (They are made with status Open.)`)) return;
    let ok = 0; for (const i of missing) { if (await createJobCardForInvoice(i, i.id, quotes)) ok++; }
    setMsg(`${ok} job card(s) created.`); load();
  }
  async function setStatus(j, status) {
    await supabase.from("job_cards").update({ status, completed_date: ["Done", "Invoiced"].includes(status) ? today : null }).eq("id", j.id); load();
  }
  async function remove(j) { if (!window.confirm(`Delete job card ${j.number}? Stock already issued to it stays issued.`)) return; await supabase.from("job_cards").delete().eq("id", j.id); setOpenId(null); load(); }
  async function saveHours(j, hours) { const { error } = await supabase.from("job_cards").update({ hours }).eq("id", j.id); if (error) setMsg("Save failed: " + error.message); else load(); }
  async function issue(j, itemId, qty) {
    const it = items.find(i => i.id === itemId), q = Math.abs(n(qty));
    if (!it || !q) { setMsg("Choose a stock item and a quantity."); return false; }
    const have = moves.filter(m => m.item_id === it.id).reduce((s, m) => s + n(m.qty), 0);
    if (have - q < 0 && !window.confirm(`Only ${q3(have)} ${it.unit} on hand. Issue ${q3(q)} anyway?`)) return false;
    const { error } = await supabase.from("stock_moves").insert({ item_id: it.id, move_date: today, kind: "out", qty: -q, unit_cost: n(it.cost), project_id: j.project_id || null, job_id: j.id, ref: `Job card ${j.number}` });
    if (error) { setMsg("Issue failed: " + error.message); return false; }
    setMsg(`${q3(q)} ${it.unit} of ${it.name} issued to ${j.number}.`); load(); return true;
  }
  async function returnStock(m) {
    if (!window.confirm("Return this material to stock (removes it from the job)?")) return;
    await supabase.from("stock_moves").delete().eq("id", m.id); load();
  }

  if (loading) return <Card>Loading job cards…</Card>;
  const counts = STATUSES.map(s => [s, jobs.filter(j => j.status === s).length]);
  const F = stable("jobs.jsx:F:98", ({ label, f, type, w = 160 }) => <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label><input type={type || "text"} step="any" style={inputStyle} value={edit[f] ?? ""} onChange={e => setEdit({ ...edit, [f]: e.target.value })} /></div>);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 10, padding: "8px 12px", fontSize: 13, display: "flex", justifyContent: "space-between" }}><span>{msg}</span><button onClick={() => setMsg(null)} style={{ border: "none", background: "none", cursor: "pointer", color: COLORS.ink }}>✕</button></div>}
      {edit && (
        <Card>
          <SectionTitle>{edit.id ? `Edit job card ${edit.number}` : "New job card"}</SectionTitle>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <F label="Job title" f="title" w={280} /><F label="Client" f="client_name" />
            <div style={{ flex: "1 1 200px" }}><Label>Project</Label><select style={inputStyle} value={edit.project_id || ""} onChange={e => setEdit({ ...edit, project_id: e.target.value })}><option value="">— none —</option>{projects.map(p => <option key={p.id} value={p.id}>{p.code ? p.code + " – " : ""}{p.name}</option>)}</select></div>
            <div style={{ flex: "1 1 130px" }}><Label>Status</Label><select style={inputStyle} value={edit.status} onChange={e => setEdit({ ...edit, status: e.target.value })}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select></div>
            <div style={{ flex: "1 1 120px" }}><Label>Priority</Label><select style={inputStyle} value={edit.priority} onChange={e => setEdit({ ...edit, priority: e.target.value })}>{PRIORITIES.map(s => <option key={s}>{s}</option>)}</select></div>
            <div style={{ flex: "1 1 220px" }}><Label>Linked quotation</Label><select style={inputStyle} value={edit.quote_id || ""} onChange={e => { const q = quotes.find(x => x.id === e.target.value); setEdit({ ...edit, quote_id: q?.id || null, quote_ref: q?.reference || "", client_name: edit.client_name || q?.client || "", project_id: edit.project_id || q?.projectId || "" }); }}><option value="">— none —</option>{quotes.map(q => <option key={q.id} value={q.id}>{q.reference || "—"} – {q.client}</option>)}</select></div>
            <div style={{ flex: "1 1 220px" }}><Label>Linked invoice</Label><select style={inputStyle} value={edit.invoice_id || ""} onChange={e => { const i = invoices.find(x => x.id === e.target.value); setEdit({ ...edit, invoice_id: i?.id || null, invoice_ref: i?.reference || "", quote_ref: edit.quote_ref || i?.quoteRef || "", client_name: edit.client_name || i?.client || "", project_id: edit.project_id || i?.projectId || "" }); }}><option value="">— none —</option>{invoices.map(i => <option key={i.id} value={i.id}>{i.reference || "—"} – {i.client}</option>)}</select></div>
            <F label="Due date" f="due_date" type="date" w={150} /><F label="Assigned to" f="assigned_to" /><F label="Amount quoted (R)" f="quoted" type="number" w={150} /><F label="Labour cost per hour (R)" f="labour_rate" type="number" w={170} />
          </div>
          <div style={{ height: 10 }} /><Label>Work description / instructions</Label>
          <textarea style={{ ...inputStyle, minHeight: 80 }} value={edit.description ?? ""} onChange={e => setEdit({ ...edit, description: e.target.value })} />
          <div style={{ height: 12 }} /><div style={{ display: "flex", gap: 8 }}><Button onClick={() => save(edit)}>Save job card</Button><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button></div>
        </Card>
      )}

      {open ? <JobDetail onSend={onSend} job={open} figures={jobFigures(open, moves)} items={items} moves={moves} projectName={pname(open.project_id)} canEdit={canEdit} canUseStock={canUseStock} onBack={() => setOpenId(null)} onEdit={() => setEdit(open)} onStatus={s => setStatus(open, s)} onDelete={() => remove(open)} onHours={h => saveHours(open, h)} onIssue={(i, q) => issue(open, i, q)} onReturn={returnStock} onPrint={onPrint} /> : (
        <>
          <Card>
            <div style={{ display: "flex", gap: 22, flexWrap: "wrap" }}>
              {counts.map(([s, c]) => <div key={s} onClick={() => setStF(stF === s ? "" : s)} style={{ cursor: "pointer", opacity: stF && stF !== s ? 0.45 : 1 }}><StatBlock label={s} value={String(c)} color={SC[s]} /></div>)}
              <StatBlock label="Overdue" value={String(rows.filter(r => r.late).length)} color={rows.some(r => r.late) ? COLORS.rust : COLORS.textMute} />
            </div>
          </Card>
          <Card>
            <SectionTitle right={<div style={{ display: "flex", gap: 8 }}>{canEdit && <Button onClick={() => setEdit({ status: "Open", priority: "Normal", quoted: 0, labour_rate: 0 })}>+ New job card</Button>}{canEdit && <Button variant="secondary" onClick={makeMissing}>Create job cards for invoices without one</Button>}<Button variant="secondary" onClick={() => downloadCSV("job-cards.csv", [["No.", "Title", "Client", "Project", "Status", "Priority", "Due", "Assigned", "Quoted", "Cost"], ...rows.map(j => [j.number, j.title, j.client_name, j.project, j.status, j.priority, j.due_date, j.assigned_to, j.quoted, r2(jobFigures(j, moves).cost)])])}>CSV</Button></div>}>Workshop job cards</SectionTitle>
            <FilterBar f={flt} setF={setFlt} names={jobs.map(j => j.client_name)} total={jobs.length} shown={shown.length} textPlaceholder="Search job, client, person…" extra={stF && <Button variant="secondary" style={{ padding: "6px 14px" }} onClick={() => setStF("")}>Status: {stF} ✕</Button>} />
            <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><Th>No.</Th><Th>Job</Th><Th>Client</Th><Th>Quotation / Invoice</Th><Th>Assigned</Th><Th>Due</Th><Th>Priority</Th><Th>Status</Th><Th right>Quoted</Th><Th right>Cost so far</Th><Th></Th></tr></thead>
              <tbody>
                {shown.map(j => { const f = jobFigures(j, moves); return (
                  <tr key={j.id}><Td><span className="ledger-mono">{j.number}</span></Td>
                    <Td><a href="#o" onClick={e => { e.preventDefault(); setOpenId(j.id); }} style={{ color: COLORS.brass, fontWeight: 600 }}>{j.title}</a>{j.project && <><br /><small style={{ color: COLORS.textMute }}>{j.project}</small></>}</Td>
                    <Td>{j.client_name}</Td><Td><small>{[j.quote_ref, j.invoice_ref].filter(Boolean).join(" → ") || "—"}</small></Td><Td>{j.assigned_to}</Td>
                    <Td><span className="ledger-mono">{j.due_date || "—"}</span> {j.late && <Badge color={COLORS.rust}>LATE</Badge>}</Td>
                    <Td><Badge color={PC[j.priority]}>{j.priority}</Badge></Td>
                    <Td>{canEdit ? <select value={j.status} onChange={e => setStatus(j, e.target.value)} style={{ ...inputStyle, width: "auto", padding: "3px 6px", color: SC[j.status] }}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select> : <Badge color={SC[j.status]}>{j.status}</Badge>}</Td>
                    <Td right>{n(j.quoted) ? fmtMoney(j.quoted) : "—"}</Td><Td right>{fmtMoney(f.cost)}</Td>
                    <Td><Button variant="secondary" style={{ padding: "3px 12px" }} onClick={() => setOpenId(j.id)}>Open</Button></Td></tr>); })}
                {!shown.length && <tr><Td><span style={{ color: COLORS.textMute }}>{jobs.length ? "No job cards match." : "No job cards yet. Click “+ New job card”."}</span></Td></tr>}
              </tbody>
            </table></div>
          </Card>
        </>
      )}
    </div>
  );
}

function JobDetail({ onSend, job, figures: f, items, moves, projectName, canEdit, canUseStock, onBack, onEdit, onStatus, onDelete, onHours, onIssue, onReturn, onPrint }) {
  const [h, setH] = useState({ date: todayISO(), person: job.assigned_to || "", hours: "", note: "" });
  const [iss, setIss] = useState({ item: "", qty: "" });
  const hours = job.hours || [];
  const onHand = id => moves.filter(m => m.item_id === id).reduce((s, m) => s + n(m.qty), 0);
  const addHours = () => { if (!n(h.hours)) return; onHours([...hours, { id: uid(), date: h.date, person: h.person, hours: n(h.hours), note: h.note }]); setH({ ...h, hours: "", note: "" }); };
  const itemName = id => items.find(i => i.id === id)?.name || "(item)";
  const printPayload = () => ({ job, project: projectName, figures: f, hours, mats: f.mats.map(m => ({ name: itemName(m.item_id), qty: -n(m.qty), unit: items.find(i => i.id === m.item_id)?.unit || "", cost: -n(m.qty) * n(m.unit_cost) })) });
  const print = () => onPrint({ type: "jobCard", payload: printPayload() });
  return (
    <>
      <Card>
        <SectionTitle sub={`${job.client_name || "No client"}${projectName ? " · " + projectName : ""}${job.quote_ref ? " · Quotation " + job.quote_ref : ""}${job.invoice_ref ? " · Invoice " + job.invoice_ref : ""}`} right={<Button variant="secondary" onClick={onBack}>← All job cards</Button>}>{job.number} – {job.title}</SectionTitle>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {canEdit && <select value={job.status} onChange={e => onStatus(e.target.value)} style={{ ...inputStyle, width: "auto" }}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select>}
          {canEdit && <Button variant="secondary" onClick={onEdit}>Edit details</Button>}
          <Button variant="secondary" onClick={print}>Print job card</Button>{onSend && <Button variant="secondary" onClick={() => onSend({ kind: "job_card", ref: job.number, clientName: job.client_name, project: projectName || job.title, printTarget: { type: "jobCard", payload: printPayload() }, filename: `Job card ${job.number}` })}>Send</Button>}
          {canEdit && <Button variant="danger" onClick={onDelete}>Delete</Button>}
        </div>
        {job.description && <div style={{ whiteSpace: "pre-line", fontSize: 13, marginBottom: 12 }}>{job.description}</div>}
        <div style={{ display: "flex", gap: 26, flexWrap: "wrap" }}>
          <StatBlock label="Quoted" value={n(job.quoted) ? fmtMoney(job.quoted) : "—"} /><StatBlock label={`Labour (${q3(f.hrs)} h)`} value={fmtMoney(f.lab)} /><StatBlock label="Materials" value={fmtMoney(f.matCost)} /><StatBlock label="Total cost" value={fmtMoney(f.cost)} color={COLORS.brass} />
          {n(job.quoted) > 0 && <StatBlock label="Margin (quoted − cost)" value={fmtMoney(f.margin)} color={f.margin >= 0 ? COLORS.green : COLORS.rust} />}
        </div>
      </Card>
      <Card>
        <SectionTitle>Time on this job</SectionTitle>
        {canEdit && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
          <input type="date" style={{ ...inputStyle, width: 150 }} value={h.date} onChange={e => setH({ ...h, date: e.target.value })} />
          <input placeholder="Person" style={{ ...inputStyle, width: 170 }} value={h.person} onChange={e => setH({ ...h, person: e.target.value })} />
          <input placeholder="Hours" inputMode="decimal" style={{ ...inputStyle, width: 90 }} value={h.hours} onChange={e => setH({ ...h, hours: e.target.value })} />
          <input placeholder="What was done" style={{ ...inputStyle, flex: "1 1 220px", width: "auto" }} value={h.note} onChange={e => setH({ ...h, note: e.target.value })} />
          <Button onClick={addHours}>Add hours</Button></div>}
        <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><Th>Date</Th><Th>Person</Th><Th right>Hours</Th><Th>Note</Th><Th></Th></tr></thead>
          <tbody>{hours.map(x => <tr key={x.id}><Td><span className="ledger-mono">{x.date}</span></Td><Td>{x.person}</Td><Td right>{q3(n(x.hours))}</Td><Td>{x.note}</Td><Td>{canEdit && <Button variant="danger" style={{ padding: "2px 10px" }} onClick={() => onHours(hours.filter(y => y.id !== x.id))}>✕</Button>}</Td></tr>)}
            {!hours.length && <tr><Td><span style={{ color: COLORS.textMute }}>No time logged yet.</span></Td></tr>}</tbody></table>
        {!n(job.labour_rate) && hours.length > 0 && <div style={{ fontSize: 12, color: COLORS.rust, marginTop: 8 }}>Set the “Labour cost per hour” in Edit details to include labour in the job cost.</div>}
      </Card>
      <Card>
        <SectionTitle sub="Materials taken from the Stock tab are deducted from stock and costed to this job.">Materials used</SectionTitle>
        {canEdit && canUseStock && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
          <select style={{ ...inputStyle, flex: "1 1 280px", width: "auto" }} value={iss.item} onChange={e => setIss({ ...iss, item: e.target.value })}><option value="">Select stock item…</option>{items.map(i => <option key={i.id} value={i.id}>{i.name} – {q3(onHand(i.id))} {i.unit} on hand</option>)}</select>
          <input placeholder="Quantity" inputMode="decimal" style={{ ...inputStyle, width: 110 }} value={iss.qty} onChange={e => setIss({ ...iss, qty: e.target.value })} />
          <Button onClick={async () => { if (await onIssue(iss.item, iss.qty)) setIss({ item: "", qty: "" }); }}>Issue to job</Button></div>}
        {canEdit && !canUseStock && <div style={{ fontSize: 12, color: COLORS.textMute, marginBottom: 8 }}>Your role cannot issue stock; ask the store controller.</div>}
        <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><Th>Date</Th><Th>Item</Th><Th right>Qty</Th><Th right>Cost</Th><Th></Th></tr></thead>
          <tbody>{f.mats.map(m => <tr key={m.id}><Td><span className="ledger-mono">{m.move_date}</span></Td><Td>{itemName(m.item_id)}</Td><Td right>{q3(-n(m.qty))}</Td><Td right>{fmtMoney(-n(m.qty) * n(m.unit_cost))}</Td><Td>{canEdit && canUseStock && <Button variant="secondary" style={{ padding: "2px 10px" }} onClick={() => onReturn(m)}>Return</Button>}</Td></tr>)}
            {!f.mats.length && <tr><Td><span style={{ color: COLORS.textMute }}>No materials issued yet.</span></Td></tr>}</tbody></table>
      </Card>
    </>
  );
}

export function JobCardDoc({ job, project, figures, hours, mats }) {
  const c = { padding: "4px 6px", borderBottom: `1px solid ${COLORS.line}`, fontSize: 11 };
  const row = (a, b) => <div style={{ display: "flex", gap: 8, fontSize: 12, marginBottom: 3 }}><span style={{ width: 110, color: COLORS.textMute }}>{a}</span><b>{b || "—"}</b></div>;
  return (
    <div>
      <div className="ledger-serif" style={{ fontSize: 22, fontWeight: 700 }}>Job card {job.number}</div>
      <div style={{ fontSize: 15, fontWeight: 600, margin: "4px 0 10px" }}>{job.title}</div>
      <div style={{ display: "flex", gap: 30 }}><div style={{ flex: 1 }}>{row("Client", job.client_name)}{row("Project", project)}{row("Quotation", job.quote_ref)}{row("Invoice", job.invoice_ref)}{row("Assigned to", job.assigned_to)}</div><div style={{ flex: 1 }}>{row("Status", job.status)}{row("Priority", job.priority)}{row("Due date", job.due_date)}</div></div>
      {job.description && <div style={{ whiteSpace: "pre-line", fontSize: 12, margin: "12px 0", padding: 10, border: `1px solid ${COLORS.line}`, borderRadius: 6 }}>{job.description}</div>}
      <div style={{ fontWeight: 700, margin: "12px 0 4px" }}>Materials</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}><tbody>{mats.map((m, i) => <tr key={i}><td style={c}>{m.name}</td><td style={{ ...c, textAlign: "right" }}>{q3(m.qty)} {m.unit}</td></tr>)}{!mats.length && <tr><td style={c}>—</td><td style={c} /></tr>}</tbody></table>
      <div style={{ fontWeight: 700, margin: "12px 0 4px" }}>Time</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr>{["Date", "Person", "Hours", "Done"].map((h, i) => <th key={h} style={{ ...c, textAlign: i === 2 ? "right" : "left", color: COLORS.textMute }}>{h}</th>)}</tr></thead>
        <tbody>{hours.map(x => <tr key={x.id}><td style={c}>{x.date}</td><td style={c}>{x.person}</td><td style={{ ...c, textAlign: "right" }}>{q3(n(x.hours))}</td><td style={c}>{x.note}</td></tr>)}
          {Array.from({ length: Math.max(0, 6 - hours.length) }).map((_, i) => <tr key={"b" + i}><td style={{ ...c, height: 20 }} /><td style={c} /><td style={c} /><td style={c} /></tr>)}</tbody></table>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 40, fontSize: 11 }}><div style={{ borderTop: `1px solid ${COLORS.ink}`, width: 220, paddingTop: 4 }}>Completed by</div><div style={{ borderTop: `1px solid ${COLORS.ink}`, width: 220, paddingTop: 4 }}>Supervisor sign-off / date</div></div>
    </div>
  );
}
