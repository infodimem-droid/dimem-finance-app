import React, { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { COLORS, inputStyle, todayISO } from "../ui.jsx";

// Allocation = which job an income / expense belongs to.
// { type: "project" | "quotation" | "invoice" | "job_card" | "overhead", id, label }
export const JOB_TYPES = ["project", "quotation", "invoice", "job_card"];
export const TYPE_LABEL = { project: "Project", quotation: "Quotation", invoice: "Invoice", job_card: "Job card", overhead: "General overhead" };
export const OVERHEAD = { type: "overhead", id: null, label: "General overhead" };

export function allocOptions(type, { projects = [], quotes = [], invoices = [], jobs = [] }) {
  if (type === "project") return projects.map(p => [p.id, `${p.code ? p.code + " – " : ""}${p.name} (${p.client_name || "no client"})`]);
  if (type === "quotation") return quotes.map(q => [q.id, `${q.reference || "—"} – ${q.client}${q.project ? " – " + q.project : ""}`]);
  if (type === "invoice") return invoices.map(i => [i.id, `${i.reference || "—"} – ${i.client}${i.project ? " – " + i.project : ""}`]);
  if (type === "job_card") return jobs.map(j => [j.id, `${j.number} – ${j.title}`]);
  return [];
}

export function resolveAlloc(type, id, { projects = [], quotes = [], invoices = [], jobs = [] }) {
  const proj = x => projects.find(p => p.id === x);
  if (type === "project") { const p = proj(id); if (!p) return null; const q = quotes.filter(x => x.projectId === p.id)[0]; const i = invoices.filter(x => x.projectId === p.id)[0]; return { project_id: p.id, client_name: p.client_name || "", project_name: p.name, quote_ref: q?.reference || "", invoice_ref: i?.reference || "", job_ref: "", project_status: p.status }; }
  if (type === "quotation") { const q = quotes.find(x => x.id === id); if (!q) return null; const p = proj(q.projectId); const i = invoices.find(x => x.quoteRef === q.reference); return { project_id: q.projectId || null, quote_id: q.id, client_name: q.client, project_name: p?.name || q.project || "", quote_ref: q.reference || "", invoice_ref: i?.reference || "", job_ref: "", project_status: p?.status || "" }; }
  if (type === "invoice") { const i = invoices.find(x => x.id === id); if (!i) return null; const p = proj(i.projectId); return { project_id: i.projectId || null, invoice_id: i.id, client_name: i.client, project_name: p?.name || i.project || "", quote_ref: i.quoteRef || "", invoice_ref: i.reference || "", job_ref: "", project_status: p?.status || "" }; }
  const j = jobs.find(x => x.id === id); if (!j) return null; const p = proj(j.project_id);
  return { project_id: j.project_id || null, job_card_id: j.id, client_name: j.client_name || p?.client_name || "", project_name: p?.name || "", quote_ref: j.quote_ref || "", invoice_ref: j.invoice_ref || "", job_ref: j.number, project_status: p?.status || "" };
}

export function costCategory(cat) {
  const c = String(cat || "").toLowerCase();
  if (/payroll|wage|labour|salar/.test(c)) return "Labour";
  if (/suppl|material|steel|hardware|stock/.test(c)) return "Materials";
  if (/contractor|subcontract/.test(c)) return "Subcontractor";
  if (/travel|transport|fuel|freight|delivery/.test(c)) return "Transport";
  return "Other";
}

export async function fetchJobs() {
  const { data } = await supabase.from("job_cards").select("id,number,title,client_name,project_id,quote_ref,invoice_ref");
  return data || [];
}

async function writeJobCost(tx, alloc, ctx, email) {
  if (tx.type !== "expense" || !alloc || !JOB_TYPES.includes(alloc.type)) return null;
  const inh = resolveAlloc(alloc.type, alloc.id, ctx); if (!inh) return null;
  const amount = Number(tx.amount) || 0;
  const row = { link_type: alloc.type, project_id: inh.project_id || null, quote_id: inh.quote_id || null, invoice_id: inh.invoice_id || null, job_card_id: inh.job_card_id || null,
    client_name: inh.client_name, project_name: inh.project_name, quote_ref: inh.quote_ref, invoice_ref: inh.invoice_ref, job_ref: inh.job_ref, project_status: inh.project_status,
    category: costCategory(tx.category), description: "Bank: " + (tx.description || tx.category || ""), supplier: tx.description || "", qty: 1, unit_cost: amount, amount,
    cost_date: tx.date || todayISO(), created_by: email || "", source_tx: String(tx.id) };
  const { error } = await supabase.from("job_costs").insert(row);
  return error || null;
}

const allocCols = a => a && a.type ? { alloc_type: a.type, alloc_id: a.id ? String(a.id) : null, alloc_label: a.label || TYPE_LABEL[a.type] } : { alloc_type: null, alloc_id: null, alloc_label: null };

// Saves a transaction and, for an expense given to a job, also records it as a cost on that job.
export async function postTransaction(t, alloc, ctx, email) {
  const row = { date: t.date, type: t.type, method: t.method || "bank", category: t.category, description: t.description || "", amount: t.amount, ...allocCols(alloc) };
  const { data, error } = await supabase.from("transactions").insert(row).select().single();
  if (error) return { error };
  const jerr = await writeJobCost({ ...row, id: data?.id }, alloc, ctx, email);
  return { data, jobCostError: jerr };
}
// Gives an existing transaction (e.g. imported from CSV) its job.
export async function allocateExisting(tx, alloc, ctx, email) {
  const { error } = await supabase.from("transactions").update(allocCols(alloc)).eq("id", tx.id);
  if (error) return { error };
  await supabase.from("job_costs").delete().eq("source_tx", String(tx.id));
  const jerr = await writeJobCost(tx, alloc, ctx, email);
  return { jobCostError: jerr };
}

export function AllocPicker({ value, onChange, ctx, allowNone = false, width = 170 }) {
  const [jobs, setJobs] = useState(ctx.jobs || []);
  useEffect(() => { if (!ctx.jobs) fetchJobs().then(setJobs).catch(() => {}); }, []);
  const full = { ...ctx, jobs };
  const type = value?.type || "";
  const opts = allocOptions(type, full);
  const mk = (t, id) => { const o = allocOptions(t, full).find(x => String(x[0]) === String(id)); return { type: t, id: id || null, label: o ? o[1] : TYPE_LABEL[t] }; };
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      <select className="ledger-input" data-testid="alloc-type" style={{ ...inputStyle, width }} value={type} onChange={e => { const t = e.target.value; onChange(t ? (t === "overhead" ? OVERHEAD : { type: t, id: null, label: "" }) : null); }}>
        <option value="">{allowNone ? "Not linked" : "Choose job…"}</option>
        <option value="overhead">General overhead</option>
        <option value="project">Project</option><option value="quotation">Quotation</option><option value="invoice">Invoice</option><option value="job_card">Job card</option>
      </select>
      {JOB_TYPES.includes(type) && (
        <select className="ledger-input" data-testid="alloc-item" style={{ ...inputStyle, width: width + 70 }} value={value?.id || ""} onChange={e => onChange(mk(type, e.target.value))}>
          <option value="">Choose…</option>{opts.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
        </select>)}
    </div>
  );
}
export const allocComplete = a => !!a && (a.type === "overhead" || (JOB_TYPES.includes(a.type) && !!a.id));
export function AllocBadge({ tx }) {
  if (tx.alloc_type) return <span style={{ color: COLORS.textMain }}>{tx.alloc_label || TYPE_LABEL[tx.alloc_type]}</span>;
  return <span style={{ color: tx.type === "expense" ? COLORS.rust : COLORS.textMute, fontWeight: 600 }}>{tx.type === "expense" ? "Not allocated" : "—"}</span>;
}

// Gives many transactions the same job at once (used for the bulk "Apply allocation" on the Transactions list).
export async function bulkAllocate(txs, alloc, ctx, email) {
  const ids = txs.map(t => t.id);
  for (let i = 0; i < ids.length; i += 150) {
    const chunk = ids.slice(i, i + 150);
    const { error } = await supabase.from("transactions").update(allocCols(alloc)).in("id", chunk);
    if (error) return { error };
    await supabase.from("job_costs").delete().in("source_tx", chunk.map(String));
  }
  if (alloc && JOB_TYPES.includes(alloc.type)) {
    const inh = resolveAlloc(alloc.type, alloc.id, ctx);
    const rows = inh ? txs.filter(t => t.type === "expense").map(t => ({ link_type: alloc.type, project_id: inh.project_id || null, quote_id: inh.quote_id || null, invoice_id: inh.invoice_id || null, job_card_id: inh.job_card_id || null,
      client_name: inh.client_name, project_name: inh.project_name, quote_ref: inh.quote_ref, invoice_ref: inh.invoice_ref, job_ref: inh.job_ref, project_status: inh.project_status,
      category: costCategory(t.category), description: "Bank: " + (t.description || t.category || ""), supplier: t.description || "", qty: 1, unit_cost: Number(t.amount) || 0, amount: Number(t.amount) || 0,
      cost_date: t.date || todayISO(), created_by: email || "", source_tx: String(t.id) })) : [];
    for (let i = 0; i < rows.length; i += 200) { const { error } = await supabase.from("job_costs").insert(rows.slice(i, i + 200)); if (error) return { error }; }
  }
  return {};
}
export async function bulkCategory(txs, category) {
  const ids = txs.map(t => t.id);
  for (let i = 0; i < ids.length; i += 150) {
    const chunk = ids.slice(i, i + 150);
    const { error } = await supabase.from("transactions").update({ category }).in("id", chunk);
    if (error) return { error };
    await supabase.from("job_costs").update({ category: costCategory(category) }).in("source_tx", chunk.map(String));
  }
  return {};
}
