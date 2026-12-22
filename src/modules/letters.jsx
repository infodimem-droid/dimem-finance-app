import React, { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { FilterBar, EMPTY_FILTER, applyFilter, COLORS, Card, SectionTitle, Button, Label, Th, Td, inputStyle, todayISO, uid, stable} from "../ui.jsx";
import { LETTER_TYPES, CLOSINGS, fillLetter } from "./letterTemplates.js";

const nextRef = list => { const y = new Date().getFullYear(); let m = 0; list.forEach(l => { if (l.ref?.startsWith(`LET${y}-`)) m = Math.max(m, parseInt(l.ref.slice(8), 10) || 0); }); return `LET${y}-${String(m + 1).padStart(3, "0")}`; };
const longDate = iso => { try { return new Date(iso + "T12:00:00").toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" }); } catch { return iso; } };
const SIG_KEY = "ledger_letter_signatory";
const loadSig = () => { try { return JSON.parse(localStorage.getItem(SIG_KEY)) || {}; } catch { return {}; } };

export function LetterDoc({ letter }) {
  const r = letter.recipient || {};
  const sig = letter.signatory || {};
  const P = { fontSize: 12.5, lineHeight: 1.55, color: "#1d2024" };
  return (
    <div style={{ ...P, minHeight: 520 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 20, marginBottom: 14 }}>
        <div>
          {r.attention && <div style={{ fontWeight: 700 }}>{r.attention}</div>}
          {r.name && <div style={{ fontWeight: r.attention ? 400 : 700 }}>{r.name}</div>}
          {r.title && <div>{r.title}</div>}
          {r.org && <div>{r.org}</div>}
          {String(r.address || "").split("\n").filter(Boolean).map((l, i) => <div key={i}>{l}</div>)}
          {r.email && <div style={{ color: "#555" }}>{r.email}</div>}
        </div>
        <div style={{ textAlign: "right", fontSize: 12 }}>
          <div>{longDate(letter.letter_date)}</div>
          <div style={{ color: "#555" }}>Our ref: {letter.ref}</div>
          {letter.your_ref && <div style={{ color: "#555" }}>Your ref: {letter.your_ref}</div>}
        </div>
      </div>
      <div style={{ marginBottom: 10 }}>{letter.salutation}</div>
      {letter.subject && <div style={{ fontWeight: 800, textDecoration: "underline", marginBottom: 10 }}>{letter.subject}</div>}
      <div style={{ whiteSpace: "pre-wrap", textAlign: "justify" }}>{letter.body}</div>
      <div style={{ marginTop: 16, breakInside: "avoid" }}>
        <div>{letter.closing}</div>
        <div style={{ height: 46 }} />
        <div style={{ borderTop: "1px solid #444", width: 220, paddingTop: 3, fontWeight: 700 }}>{sig.name}</div>
        {sig.title && <div>{sig.title}</div>}
        {sig.company && <div>{sig.company}</div>}
      </div>
      {letter.enclosures && <div style={{ marginTop: 12, fontSize: 11.5 }}><b>Enclosures:</b> {letter.enclosures}</div>}
      {letter.cc && <div style={{ marginTop: 4, fontSize: 11.5 }}><b>Cc:</b> {letter.cc}</div>}
    </div>
  );
}

export default function LettersModule({ clients, canEdit, onPrint, onSend, companyName }) {
  const [list, setList] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [contractors, setContractors] = useState([]);
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  const [flt, setFlt] = useState(EMPTY_FILTER);
  const [src, setSrc] = useState("other");
  async function load() {
    const [a, e, c] = await Promise.all([supabase.from("letters").select("*").order("created_at", { ascending: false }), supabase.from("employees").select("id,full_name,job_title,email"), supabase.from("contractors").select("id,name,contact,email")]);
    if (a.error) setMsg("Could not load letters: " + a.error.message + " — has the Phase 12 SQL been run?"); else setList(a.data || []);
    setEmployees(e.data || []); setContractors(c.data || []);
  }
  useEffect(() => { load(); }, []);

  const vars = (rec) => ({ name: rec?.name || rec?.attention || "Sir / Madam", org: rec?.org || "", company: companyName || "DiMEM (Pty) Ltd", date: longDate(todayISO()) });
  const start = () => { const sig = loadSig(); setSrc("other"); setF({ ref: nextRef(list), letter_date: todayISO(), category: "blank", subject: "", your_ref: "", recipient: { name: "", attention: "", title: "", org: "", address: "", email: "" }, salutation: "Dear Sir / Madam,", body: "", closing: "Yours faithfully", signatory: { name: sig.name || "", title: sig.title || "", company: companyName || "" }, cc: "", enclosures: "", _touched: false }); };
  const edit = l => { setSrc("other"); setF({ ...l, your_ref: l.your_ref || "", cc: l.cc || "", enclosures: l.enclosures || "", _touched: true }); };

  function pickType(id) {
    const t = LETTER_TYPES.find(x => x.id === id); if (!t) return;
    if (f._touched && f.body.trim() && !window.confirm("Replace the text below with the standard wording for this subject?")) { setF({ ...f, category: id }); return; }
    const v = vars(f.recipient);
    setF({ ...f, category: id, subject: fillLetter(t.subject, v), salutation: salutationFor(t, f.recipient), body: fillLetter(t.body, v), closing: t.closing, _touched: false });
  }
  const salutationFor = (t, rec) => /^Dear \{name\}/.test(t.salutation) ? `Dear ${rec?.name || rec?.attention || "Sir / Madam"},` : t.salutation;
  function setRec(patch) {
    const rec = { ...f.recipient, ...patch };
    const t = LETTER_TYPES.find(x => x.id === f.category);
    const sal = !f._touched && t ? salutationFor(t, rec) : f.salutation;
    setF({ ...f, recipient: rec, salutation: sal });
  }
  function pickSource(kind, id) {
    if (kind === "client") { const c = clients.find(x => x.id === id); if (c) setRec({ name: c.contact || "", attention: "", title: "", org: c.name, address: c.address || "", email: c.email || "" }); }
    if (kind === "employee") { const e = employees.find(x => x.id === id); if (e) setRec({ name: e.full_name, attention: "", title: e.job_title || "", org: companyName || "", address: "", email: e.email || "" }); }
    if (kind === "contractor") { const c = contractors.find(x => x.id === id); if (c) setRec({ name: c.contact || "", attention: "", title: "", org: c.name, address: "", email: c.email || "" }); }
  }
  async function save(then) {
    if (!f.body.trim() && !f.subject.trim()) { setMsg("Write the subject or the letter text first."); return null; }
    const row = { ref: f.ref, letter_date: f.letter_date, category: f.category, subject: f.subject, your_ref: f.your_ref, recipient: f.recipient, salutation: f.salutation, body: f.body, closing: f.closing, signatory: f.signatory, cc: f.cc, enclosures: f.enclosures };
    try { localStorage.setItem(SIG_KEY, JSON.stringify({ name: f.signatory.name, title: f.signatory.title })); } catch {}
    const { error } = f.id ? await supabase.from("letters").update(row).eq("id", f.id) : await supabase.from("letters").insert(row);
    if (error) { setMsg("Save failed: " + error.message); return null; }
    setMsg("Letter saved."); await load(); if (then) then(row); else setF(null);
    return row;
  }
  async function del(l) { if (window.confirm(`Delete letter ${l.ref}?`)) { await supabase.from("letters").delete().eq("id", l.id); load(); } }
  const doc = l => ({ letter: l });
  const sendArgs = l => ({ kind: "letter", ref: l.ref, clientName: l.recipient?.name || l.recipient?.org || "", clientEmail: l.recipient?.email || "", project: l.subject, printTarget: { type: "letter", payload: doc(l) }, filename: `Letter ${l.ref}` });
  const shown = applyFilter(list, flt, "letter_date", "subject", ["ref", "subject", "category"]);
  const F2 = stable("letters.jsx:F2:98", ({ k, label, w = 180, type, area, obj }) => {
    const val = obj ? (f[obj][k] ?? "") : (f[k] ?? ""); const on = e => obj ? setF({ ...f, [obj]: { ...f[obj], [k]: e.target.value } }) : setF({ ...f, [k]: e.target.value });
    return <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label>{area ? <textarea style={{ ...inputStyle, minHeight: 60 }} value={val} onChange={on} /> : <input type={type || "text"} style={inputStyle} value={val} onChange={on} />}</div>;
  });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 10, padding: "8px 12px", fontSize: 13, display: "flex", justifyContent: "space-between" }}><span>{msg}</span><button onClick={() => setMsg(null)} style={{ background: "none", border: "none", cursor: "pointer" }}>×</button></div>}
      <Card>
        <SectionTitle sub="Formal letters on your letterhead: pick the subject and who it goes to, then adjust the wording, print it or e-mail it as a PDF.">Letters</SectionTitle>
        {canEdit && !f && <Button data-testid="new-letter" onClick={start}>+ New letter</Button>}
      </Card>
      {f && (
        <Card>
          <SectionTitle>{f.id ? "Edit letter" : "New letter"}</SectionTitle>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <div style={{ flex: "2 1 320px" }}><Label>Subject of the letter (starts the text for you)</Label>
              <select data-testid="letter-type" style={inputStyle} value={f.category} onChange={e => pickType(e.target.value)}>{LETTER_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select></div>
            <F2 k="letter_date" label="Date" type="date" w={150} /><F2 k="ref" label="Our reference" w={140} /><F2 k="your_ref" label="Your reference" w={140} />
          </div>
          <div style={{ border: `1px solid ${COLORS.line}`, borderRadius: 8, padding: 12, marginBottom: 12 }}>
            <Label>Sent to</Label>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 8 }}>
              <div style={{ flex: "1 1 160px" }}><select data-testid="rec-source" style={inputStyle} value={src} onChange={e => setSrc(e.target.value)}><option value="other">Someone else / government / type below</option><option value="client">A client</option><option value="contractor">A contractor / supplier</option><option value="employee">An employee</option></select></div>
              {src === "client" && <div style={{ flex: "2 1 260px" }}><select data-testid="rec-pick" style={inputStyle} defaultValue="" onChange={e => pickSource("client", e.target.value)}><option value="">Select client…</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>}
              {src === "contractor" && <div style={{ flex: "2 1 260px" }}><select style={inputStyle} defaultValue="" onChange={e => pickSource("contractor", e.target.value)}><option value="">Select contractor / supplier…</option>{contractors.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>}
              {src === "employee" && <div style={{ flex: "2 1 260px" }}><select style={inputStyle} defaultValue="" onChange={e => pickSource("employee", e.target.value)}><option value="">Select employee…</option>{employees.map(c => <option key={c.id} value={c.id}>{c.full_name}</option>)}</select></div>}
            </div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 200px" }}><Label>Person's name</Label><input data-testid="rec-name" style={inputStyle} value={f.recipient.name} onChange={e => setRec({ name: e.target.value })} /></div>
              <div style={{ flex: "1 1 160px" }}><Label>Position</Label><input style={inputStyle} value={f.recipient.title} onChange={e => setRec({ title: e.target.value })} /></div>
              <div style={{ flex: "1 1 220px" }}><Label>Organisation / department</Label><input style={inputStyle} value={f.recipient.org} onChange={e => setRec({ org: e.target.value })} /></div>
              <div style={{ flex: "1 1 260px" }}><Label>Address (one line each)</Label><textarea style={{ ...inputStyle, minHeight: 54 }} value={f.recipient.address} onChange={e => setRec({ address: e.target.value })} /></div>
              <div style={{ flex: "1 1 200px" }}><Label>E-mail</Label><input style={inputStyle} value={f.recipient.email} onChange={e => setRec({ email: e.target.value })} /></div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
            <F2 k="subject" label="Subject line (printed in bold)" w={420} /><F2 k="salutation" label="Greeting" w={220} />
          </div>
          <Label>Letter text — [square brackets] show what you still need to fill in</Label>
          <textarea data-testid="letter-body" style={{ ...inputStyle, minHeight: 300, lineHeight: 1.5 }} value={f.body} onChange={e => setF({ ...f, body: e.target.value, _touched: true })} />
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
            <div style={{ flex: "1 1 160px" }}><Label>Closing</Label><select style={inputStyle} value={f.closing} onChange={e => setF({ ...f, closing: e.target.value })}>{CLOSINGS.map(c => <option key={c}>{c}</option>)}</select></div>
            <F2 k="name" label="Signed by" obj="signatory" w={190} /><F2 k="title" label="Position" obj="signatory" w={160} /><F2 k="company" label="Company line" obj="signatory" w={190} />
            <F2 k="cc" label="Cc" w={200} /><F2 k="enclosures" label="Enclosures" w={200} />
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
            <Button data-testid="letter-save" onClick={() => save()}>Save letter</Button>
            <Button variant="secondary" data-testid="letter-print" onClick={() => save(row => onPrint({ type: "letter", payload: doc(row) }))}>Save &amp; print</Button>
            <Button variant="secondary" onClick={() => save(row => onSend(sendArgs(row)))}>Save &amp; e-mail</Button>
            <Button variant="secondary" onClick={() => setF(null)}>Cancel</Button>
          </div>
        </Card>
      )}
      <Card>
        <FilterBar f={flt} setF={setFlt} names={list.map(l => l.recipient?.org || l.recipient?.name || "")} total={list.length} shown={shown.length} textPlaceholder="Search letters…" />
        <div style={{ overflowX: "auto" }}>
          <table className="ledger-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr><Th>Ref</Th><Th>Date</Th><Th>Subject</Th><Th>Sent to</Th><Th /></tr></thead>
            <tbody>
              {shown.map(l => (
                <tr key={l.id} style={{ borderBottom: `1px solid ${COLORS.line}` }}>
                  <Td>{l.ref}</Td><Td>{l.letter_date}</Td><Td>{l.subject || (LETTER_TYPES.find(t => t.id === l.category)?.label || "")}</Td><Td>{[l.recipient?.name, l.recipient?.org].filter(Boolean).join(", ")}</Td>
                  <Td style={{ whiteSpace: "nowrap" }}>
                    <Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => onPrint({ type: "letter", payload: doc(l) })}>Print</Button>
                    <Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => onSend(sendArgs(l))}>E-mail</Button>
                    {canEdit && <><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 4 }} onClick={() => edit(l)}>Edit</Button><Button variant="danger" style={{ padding: "3px 10px" }} onClick={() => del(l)}>Delete</Button></>}
                  </Td>
                </tr>
              ))}
              {!shown.length && <tr><Td colSpan={5} style={{ color: COLORS.textMute }}>No letters yet.</Td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
