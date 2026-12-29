// Import invoices from the DiMEM Studio licence shop (www.dimem.co.za/studio) into Invoices.
// Source: the shop's private link (admin.php → "Link for The Ledger") or an exported CSV / JSON file.
// New shop invoices are added as normal invoices (reference = the shop's number, e.g. DM-INV-0001, no job card);
// an EFT invoice that the shop has since marked paid is marked paid here too. Money itself is NOT posted to
// Transactions: the bank feed records the PayFast payouts and EFT payments, so nothing is counted twice.
import React, { useEffect, useState } from "react";
import Papa from "papaparse";
import { supabase } from "../supabaseClient";
import { COLORS, Card, SectionTitle, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, uid } from "../ui.jsx";

const num = (v) => { const n = Number(String(v ?? "").replace(/\s/g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const PROJECT_LABEL = "DiMEM Studio licences";

/** shop rows (JSON or CSV) → plain objects */
function normalise(rows) {
  return (rows || []).filter((r) => r && r.invoice_no).map((r) => ({
    no: String(r.invoice_no).trim(), date: String(r.date || "").slice(0, 10), status: String(r.status || "").toLowerCase(),
    method: r.method || "", customer: String(r.customer || "").trim(), contact: r.contact || "", email: r.email || "", phone: r.phone || "",
    description: r.description || "DiMEM Studio licence", users: Math.max(1, num(r.users) || 1), net: num(r.amount_excl_vat), vat: num(r.vat), total: num(r.total),
    due: String(r.due || "").slice(0, 10), paid: String(r.paid_date || "").slice(0, 10), ref: r.payment_ref || "", licence: r.licence_id || "",
  }));
}

/** what to do with each shop invoice, given the invoices already in The Ledger */
export function planImport(shopRows, invoices) {
  const byRef = new Map();
  (invoices || []).forEach((i) => { const k = i.externalRef || (i.source === "shop" ? i.reference : null); if (k) byRef.set(k, i); });
  return shopRows.map((r) => {
    const have = byRef.get(r.no);
    if (!have) return { r, action: r.status === "cancelled" ? "skip" : "add" };
    if (r.status === "paid" && have.status !== "paid") return { r, have, action: "mark-paid" };
    if (r.status === "cancelled" && have.status !== "paid") return { r, have, action: "cancelled" };
    return { r, have, action: "same" };
  });
}

function invoiceRecord(r) {
  const unit = Math.round(((r.net || r.total) / r.users) * 100) / 100;
  return {
    reference: r.no, client_name: r.customer, client_info: { name: r.customer, contact: r.contact, email: r.email, phone: r.phone },
    project: PROJECT_LABEL, issue_date: r.date, due_date: r.due || r.date, status: r.status === "paid" ? "paid" : "unpaid", paid_date: r.status === "paid" ? (r.paid || r.date) : null,
    items: [{ id: uid(), type: "item", description: r.description + (r.licence ? ` (licence ${r.licence})` : ""), quantity: r.users, unit: "licence", unitPrice: unit }],
    layout: "detailed", amount: r.total, project_id: null, quote_ref: "", source: "shop", external_ref: r.no,
  };
}

export function ShopImportCard({ invoices, clients, canEdit, onDone }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [saved, setSaved] = useState("");
  const [last, setLast] = useState(null);
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!open) return;
    supabase.from("shop_link").select("*").eq("id", 1).maybeSingle().then(({ data, error }) => {
      if (error) { setMsg("Run supabase/phase14.sql in Supabase first (" + error.message + ")."); return; }
      if (data) { setUrl(data.url || ""); setSaved(data.url || ""); setLast(data.last_import ? { at: data.last_import, n: data.last_count } : null); }
    });
  }, [open]);

  const show = (rows) => { const p = planImport(normalise(rows), invoices); setPlan(p); setMsg(p.length ? "" : "The shop has no invoices yet."); };

  async function saveUrl() {
    const u = url.trim();
    if (u && !/^https:\/\/.+ledger-export\.php\?token=[a-f0-9]{32,}$/i.test(u)) { setMsg("That does not look like the shop's link. Copy it from admin.php → \"Link for The Ledger\"."); return; }
    const { error } = await supabase.from("shop_link").update({ url: u }).eq("id", 1);
    if (error) setMsg("Could not save: " + error.message); else { setSaved(u); setMsg("Link saved."); }
  }
  async function fetchShop() {
    setBusy(true); setMsg(""); setPlan(null);
    try {
      const res = await fetch(saved || url.trim(), { cache: "no-store" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      show(j.invoices);
    } catch (e) { setMsg("Could not reach the shop: " + e.message + ". Check the link, or import a file exported from admin.php."); }
    setBusy(false);
  }
  function readFile(e) {
    const f = e.target.files && e.target.files[0]; e.target.value = "";
    if (!f) return;
    setMsg(""); setPlan(null);
    if (/\.json$/i.test(f.name)) {
      f.text().then((t) => { try { const j = JSON.parse(t); show(j.invoices || j); } catch (err) { setMsg("Not a licence-shop JSON file."); } });
    } else {
      Papa.parse(f, { header: true, skipEmptyLines: true, complete: (r) => show(r.data), error: () => setMsg("Could not read the CSV file.") });
    }
  }

  async function runImport() {
    if (!plan) return;
    setBusy(true); let added = 0, paid = 0; const errs = [];
    const known = new Set((clients || []).map((c) => c.name));
    for (const p of plan) {
      if (p.action === "add") {
        const { error } = await supabase.from("invoices").insert(invoiceRecord(p.r));
        if (error) { errs.push(`${p.r.no}: ${error.message}`); continue; }
        added++;
        if (p.r.customer && !known.has(p.r.customer)) {
          known.add(p.r.customer);
          await supabase.from("clients").insert({ name: p.r.customer, reg: "", vat: "", address: "", contact: p.r.contact || "", phone: p.r.phone || "", email: p.r.email || "" });
        }
      } else if (p.action === "mark-paid") {
        const { error } = await supabase.from("invoices").update({ status: "paid", paid_date: p.r.paid || p.r.date }).eq("id", p.have.id);
        if (error) errs.push(`${p.r.no}: ${error.message}`); else paid++;
      }
    }
    await supabase.from("shop_link").update({ last_import: new Date().toISOString(), last_count: added }).eq("id", 1);
    setLast({ at: new Date().toISOString(), n: added });
    setBusy(false); setPlan(null);
    setMsg(`${added} invoice(s) added, ${paid} marked paid.` + (errs.length ? ` Problems: ${errs.join("; ")}` : ""));
    onDone && onDone();
  }

  const counts = plan ? plan.reduce((c, p) => { c[p.action] = (c[p.action] || 0) + 1; return c; }, {}) : {};
  const todo = (counts.add || 0) + (counts["mark-paid"] || 0);
  const tag = { add: ["New", COLORS.green], "mark-paid": ["Mark paid", COLORS.green], same: ["Already in", COLORS.textMute], cancelled: ["Cancelled in shop", COLORS.rust], skip: ["Cancelled, skipped", COLORS.textMute] };

  return (
    <Card>
      <SectionTitle sub="Invoices from the DiMEM Studio licence shop (www.dimem.co.za/studio)" right={<Button variant="secondary" onClick={() => setOpen(!open)}>{open ? "Close" : "Import from licence shop"}</Button>}>Licence shop</SectionTitle>
      {open && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12, fontSize: 13 }}>
          {!canEdit && <div style={{ color: COLORS.textMute }}>Only admin and finance manager can import.</div>}
          <div>
            <Label>Shop link (admin.php → “Link for The Ledger”)</Label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input className="ledger-input" type="text" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.dimem.co.za/studio/ledger-export.php?token=…" style={{ ...inputStyle, flex: "1 1 420px" }} disabled={!canEdit} />
              <Button variant="secondary" onClick={saveUrl} disabled={!canEdit || url.trim() === saved}>Save link</Button>
              <Button onClick={fetchShop} disabled={!canEdit || busy || !(saved || url.trim())}>{busy ? "Working…" : "Fetch from shop"}</Button>
              <label style={{ display: "inline-flex", alignItems: "center", cursor: canEdit ? "pointer" : "default", border: `1px solid ${COLORS.line}`, borderRadius: 6, padding: "6px 12px", fontWeight: 600 }}>
                Import file (CSV / JSON)<input type="file" accept=".csv,.json" onChange={readFile} style={{ display: "none" }} disabled={!canEdit} />
              </label>
            </div>
            {last && <div style={{ color: COLORS.textMute, marginTop: 4 }}>Last import {new Date(last.at).toLocaleString()} · {last.n} added</div>}
          </div>
          {msg && <div style={{ color: msg.startsWith("Could") || msg.startsWith("Run") || msg.startsWith("That") ? COLORS.rust : COLORS.green }}>{msg}</div>}
          {plan && plan.length > 0 && (
            <>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead><tr><Th>Invoice</Th><Th>Date</Th><Th>Customer</Th><Th>Description</Th><Th>Shop status</Th><Th right>Total</Th><Th>Action</Th></tr></thead>
                  <tbody>{plan.map((p) => (
                    <tr key={p.r.no}><Td>{p.r.no}</Td><Td>{p.r.date}</Td><Td>{p.r.customer}</Td><Td>{p.r.description}</Td><Td>{p.r.status}{p.r.method ? ` · ${p.r.method === "eft" ? "EFT" : "PayFast"}` : ""}</Td><Td right>{fmtMoney(p.r.total)}</Td>
                      <Td><Badge color={tag[p.action][1]}>{tag[p.action][0]}</Badge></Td></tr>))}</tbody>
                </table>
              </div>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <Button onClick={runImport} disabled={!canEdit || busy || todo === 0}>{todo ? `Import ${counts.add || 0} new, mark ${counts["mark-paid"] || 0} paid` : "Nothing new to import"}</Button>
                <Button variant="secondary" onClick={() => setPlan(null)}>Cancel</Button>
                {counts.cancelled ? <span style={{ color: COLORS.rust }}>{counts.cancelled} invoice(s) were cancelled in the shop: delete them here if you no longer need them.</span> : null}
              </div>
              <div style={{ color: COLORS.textMute }}>Payments are not added to Transactions here: the bank feed already records PayFast payouts and EFT payments (category “Software licence sales”), so nothing is counted twice.</div>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
