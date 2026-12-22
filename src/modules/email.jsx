import { printTitle } from "../printTitle.js";
import React, { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { useBranding } from "../branding.jsx";
import { FilterBar, EMPTY_FILTER, applyFilter, COLORS, Card, SectionTitle, Button, Label, Badge, Th, Td, inputStyle, todayISO } from "../ui.jsx";

export const KINDS = { quotation: "Quotation", invoice: "Invoice", statement: "Statement", purchase_order: "Purchase order", job_card: "Job card", report: "Project report", payroll: "Payroll / HR document", payslip: "Payslip", letter: "Letter" };
export const DEFAULT_TEMPLATES = {
  letter: { subject: "{number}", body: "Dear {client},\n\nPlease find our letter attached.\n\nKind regards,\n{company}" },
  quotation: { subject: "Quotation {number}", body: "Dear {client},\n\nPlease find attached our quotation for your review and consideration.\n\nShould you have any questions or require any amendments, please do not hesitate to contact us.\n\nKind regards,\n{company}" },
  invoice: { subject: "Invoice {number}", body: "Dear {client},\n\nPlease find attached our invoice for the above-mentioned work.\n\nThank you for your business. We appreciate your prompt payment.\n\nKind regards,\n{company}" },
  statement: { subject: "Statement of Account", body: "Dear {client},\n\nPlease find attached your latest statement of account for your records.\n\nPlease contact us if you have any queries regarding your account.\n\nKind regards,\n{company}" },
  purchase_order: { subject: "Purchase Order {number}", body: "Dear {client},\n\nPlease find attached our purchase order {number}.\n\nKindly confirm receipt and your expected delivery date.\n\nKind regards,\n{company}" },
  job_card: { subject: "Job card {number} – {project}", body: "Dear {client},\n\nPlease find attached the job card {number} for {project}.\n\nKind regards,\n{company}" },
  payroll: { subject: "{project} – {number}", body: "Dear {client},\n\nPlease find attached the {number} ({project}).\n\nKind regards,\n{company}" },
  payslip: { subject: "Payslip – {project}", body: "Dear {client},\n\nPlease find attached your payslip for {project}.\n\nKind regards,\n{company}" },
  report: { subject: "Project report – {project}", body: "Dear {client},\n\nPlease find attached the project report for {project} dated {date}.\n\nKind regards,\n{company}" },
};
const fill = (str, v) => String(str || "").replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined ? v[k] : m));

// Turns a rendered document (DOM element) into a multi-page A4 PDF file (loaded on demand so the app stays fast).
export async function elementToPdf(el) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, H = 297; let first = true;
  const main = el.querySelector('[data-pdfsection="main"]') || el;
  const canvas = await html2canvas(main, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
  const pageCanvasH = Math.floor((canvas.width * H) / W);
  for (let y = 0; y < canvas.height; y += pageCanvasH) {
    const slice = document.createElement("canvas"); slice.width = canvas.width; slice.height = Math.min(pageCanvasH, canvas.height - y);
    const ctx = slice.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, slice.width, slice.height); ctx.drawImage(canvas, 0, y, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
    if (!first) pdf.addPage(); first = false;
    pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, W, (slice.height * W) / canvas.width);
  }
  // terms and conditions: every .tc-page is exactly one A4 page
  for (const pg of el.querySelectorAll(".tc-page")) {
    const c = await html2canvas(pg, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
    pdf.addPage(); pdf.addImage(c.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, W, H);
  }
  return pdf.output("blob");
}

export function EmailDialog({ target, templates, userEmail, makePdf, onClose }) {
  const B = useBranding();
  const kind = target.kind;
  const t = templates[kind] || DEFAULT_TEMPLATES[kind];
  const vars = { client: target.clientName || "Client", number: target.ref || "", project: target.project || "", date: todayISO(), company: B.name || "", name: target.clientName || "" };
  const [to, setTo] = useState(target.clientEmail || "");
  const [cc, setCc] = useState(""); const [bcc, setBcc] = useState("");
  const [showCc, setShowCc] = useState(false);
  const [subject, setSubject] = useState(fill(t.subject, vars));
  const [body, setBody] = useState(fill(t.body, vars));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [logId, setLogId] = useState(null);
  const fname = ((target.printTarget && !["invoice", "quote"].includes(target.printTarget.type) && printTitle(target.printTarget)) || target.filename || `${KINDS[kind]} ${target.ref || ""}`).replace(/[^A-Za-z0-9 ._-]+/g, "").trim() + ".pdf";

  async function pdf() { return makePdf(target.printTarget); }
  async function log(method) {
    const { data } = await supabase.from("email_log").insert({ doc_type: KINDS[kind], doc_ref: target.ref || "", client_name: target.clientName || "", to_addr: to, cc_addr: cc, bcc_addr: bcc, subject, method, status: "Prepared", sent_by: userEmail || "" }).select().single();
    if (data) setLogId(data.id);
  }
  const save = blob => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = fname; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  async function download() { setBusy(true); try { save(await pdf()); setNote("PDF downloaded."); } catch (e) { setNote("Could not make the PDF: " + e.message); } setBusy(false); }
  async function go(method) {
    if (!to.trim()) { setNote("Enter at least one recipient e-mail address."); return; }
    setBusy(true);
    try {
      const blob = await pdf(); save(blob);
      await log(method);
      const q = s => encodeURIComponent(s);
      if (method === "gmail") window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${q(to)}${cc ? "&cc=" + q(cc) : ""}${bcc ? "&bcc=" + q(bcc) : ""}&su=${q(subject)}&body=${q(body)}`, "_blank", "noopener");
      else if (method === "mail app") window.location.href = `mailto:${to}?${cc ? "cc=" + q(cc) + "&" : ""}${bcc ? "bcc=" + q(bcc) + "&" : ""}subject=${q(subject)}&body=${q(body)}`;
      else if (method === "share") { const file = new File([blob], fname, { type: "application/pdf" }); await navigator.share({ files: [file], title: subject, text: body }); }
      setNote(method === "share" ? "Shared." : `The e-mail is open with everything filled in. The PDF "${fname}" was saved to your Downloads folder – attach it, then press Send in your e-mail.`);
    } catch (e) { if (e.name !== "AbortError") setNote("Could not complete: " + e.message); }
    setBusy(false);
  }
  async function markSent() { if (!logId) return; await supabase.from("email_log").update({ status: "Sent", sent_at: new Date().toISOString() }).eq("id", logId); setNote("Marked as sent in the Email log."); setLogId(null); }
  const canShare = typeof navigator !== "undefined" && navigator.canShare && navigator.canShare({ files: [new File(["x"], "x.pdf", { type: "application/pdf" })] });
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(3,10,20,.65)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", overflowY: "auto", padding: "4vh 12px" }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{ background: COLORS.paperCard, border: `1px solid ${COLORS.line}`, borderRadius: 18, padding: 22, width: "100%", maxWidth: 680, color: COLORS.textMain }}>
        <SectionTitle sub={`${KINDS[kind]} ${target.ref || ""} · PDF attachment is prepared for you`} right={<Button variant="secondary" onClick={onClose}>✕</Button>}>Send document</SectionTitle>
        <Label>To {target.clientEmail ? "(from your client list)" : ""}</Label>
        <input style={inputStyle} value={to} onChange={e => setTo(e.target.value)} placeholder="client@example.com, second@example.com" />
        {!target.clientEmail && <div style={{ fontSize: 11, color: COLORS.rust, marginTop: 3 }}>No e-mail address found for this client – type it here (or add it in the Clients tab).</div>}
        <div style={{ margin: "6px 0" }}>{!showCc ? <a href="#cc" onClick={e => { e.preventDefault(); setShowCc(true); }} style={{ color: COLORS.brass, fontSize: 12 }}>+ Add CC / BCC</a> : null}</div>
        {showCc && <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><div style={{ flex: "1 1 250px" }}><Label>CC</Label><input style={inputStyle} value={cc} onChange={e => setCc(e.target.value)} /></div><div style={{ flex: "1 1 250px" }}><Label>BCC</Label><input style={inputStyle} value={bcc} onChange={e => setBcc(e.target.value)} /></div></div>}
        <div style={{ height: 8 }} /><Label>Subject</Label><input style={inputStyle} value={subject} onChange={e => setSubject(e.target.value)} />
        <div style={{ height: 8 }} /><Label>Message (you can edit it)</Label><textarea style={{ ...inputStyle, minHeight: 190, fontFamily: "inherit" }} value={body} onChange={e => setBody(e.target.value)} />
        <div style={{ fontSize: 12, color: COLORS.textMute, margin: "8px 0 12px" }}>Attachment: <b>{fname}</b></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Button onClick={() => go("gmail")}>{busy ? "Preparing…" : "Open in Gmail"}</Button>
          <Button variant="secondary" onClick={() => go("mail app")}>Open in my e-mail app</Button>
          {canShare && <Button variant="secondary" onClick={() => go("share")}>Share with attachment…</Button>}
          <Button variant="secondary" onClick={download}>Download PDF only</Button>
        </div>
        {note && <div style={{ marginTop: 12, background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 10, padding: "8px 12px", fontSize: 13 }}>{note}{logId && <> <a href="#sent" onClick={e => { e.preventDefault(); markSent(); }} style={{ color: COLORS.brass, fontWeight: 700 }}>I have sent it – mark as sent</a></>}</div>}
      </div>
    </div>
  );
}

// Email tab: templates + log (tracking)
export default function EmailTab({ templates, reloadTemplates, canEdit }) {
  const [log, setLog] = useState([]);
  const [kind, setKind] = useState("quotation");
  const [t, setT] = useState(templates.quotation || DEFAULT_TEMPLATES.quotation);
  const [msg, setMsg] = useState(null);
  const [flt, setFlt] = useState(EMPTY_FILTER);
  const [view, setView] = useState("log");
  async function load() { const { data } = await supabase.from("email_log").select("*").order("created_at", { ascending: false }); setLog(data || []); }
  useEffect(() => { load(); }, []);
  useEffect(() => { setT(templates[kind] || DEFAULT_TEMPLATES[kind]); }, [kind, templates]);
  async function saveT() { const { error } = await supabase.from("email_templates").upsert({ kind, subject: t.subject, body: t.body }, { onConflict: "kind" }); setMsg(error ? "Save failed: " + error.message + " — has the Phase 7 SQL been run?" : "Template saved."); reloadTemplates(); }
  async function resetT() { await supabase.from("email_templates").delete().eq("kind", kind); setMsg("Template reset to the standard wording."); reloadTemplates(); }
  async function mark(l) { await supabase.from("email_log").update({ status: "Sent", sent_at: new Date().toISOString() }).eq("id", l.id); load(); }
  const rows = log.map(l => ({ ...l, day: String(l.created_at || "").slice(0, 10) }));
  const shown = applyFilter(rows, flt, "day", "client_name", ["doc_ref", "to_addr", "subject", "doc_type", "client_name"]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", gap: 8 }}>{[["log", "Sent documents log"], ["templates", "E-mail templates"]].map(([k, l]) => <button key={k} onClick={() => setView(k)} className="ledger-btn" style={{ border: `1px solid ${view === k ? COLORS.brass : COLORS.line}`, background: view === k ? COLORS.brass : COLORS.field, color: view === k ? COLORS.onAccent : COLORS.ink, borderRadius: 999, padding: "7px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>{l}</button>)}</div>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 10, padding: "8px 12px", fontSize: 13 }}>{msg}</div>}
      {view === "templates" && (
        <Card>
          <SectionTitle sub="Words used when you press Send. You can still edit each e-mail before it goes. Fill-ins: {client} {number} {project} {date} {company}">E-mail templates</SectionTitle>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>{Object.entries(KINDS).map(([k, l]) => <Button key={k} variant={kind === k ? "primary" : "secondary"} onClick={() => setKind(k)}>{l}</Button>)}</div>
          <Label>Subject</Label><input style={inputStyle} disabled={!canEdit} value={t.subject} onChange={e => setT({ ...t, subject: e.target.value })} />
          <div style={{ height: 8 }} /><Label>Message</Label><textarea style={{ ...inputStyle, minHeight: 200, fontFamily: "inherit" }} disabled={!canEdit} value={t.body} onChange={e => setT({ ...t, body: e.target.value })} />
          {canEdit && <div style={{ display: "flex", gap: 8, marginTop: 12 }}><Button onClick={saveT}>Save template</Button><Button variant="secondary" onClick={resetT}>Reset to standard</Button></div>}
        </Card>
      )}
      {view === "log" && (
        <Card>
          <SectionTitle sub="Every document you prepared for e-mailing. “Prepared” means it was opened in your e-mail; press “Mark sent” once you have sent it.">Sent documents log</SectionTitle>
          <FilterBar f={flt} setF={setFlt} names={log.map(l => l.client_name)} total={log.length} shown={shown.length} textPlaceholder="Search document, recipient, subject…" />
          <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><Th>Date</Th><Th>Document</Th><Th>To</Th><Th>Subject</Th><Th>By</Th><Th>Status</Th><Th></Th></tr></thead>
            <tbody>{shown.map(l => <tr key={l.id}><Td><span className="ledger-mono">{l.day}</span></Td><Td>{l.doc_type} <b>{l.doc_ref}</b></Td><Td>{l.to_addr}{l.cc_addr && <><br /><small style={{ color: COLORS.textMute }}>cc {l.cc_addr}</small></>}</Td><Td>{l.subject}</Td><Td><small>{l.sent_by}</small></Td><Td><Badge color={l.status === "Sent" ? COLORS.green : COLORS.brass}>{l.status}</Badge></Td><Td>{l.status !== "Sent" && <Button variant="secondary" style={{ padding: "2px 10px" }} onClick={() => mark(l)}>Mark sent</Button>}</Td></tr>)}
              {!shown.length && <tr><Td><span style={{ color: COLORS.textMute }}>Nothing yet. Use the “Send” button on a quote, invoice, statement, job card or project report.</span></Td></tr>}</tbody>
          </table></div>
        </Card>
      )}
    </div>
  );
}
