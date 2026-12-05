import React, { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { COLORS, Card, SectionTitle, fmtMoney, todayISO, toNum } from "../ui.jsx";

const n = toNum;
const addDays = (iso, d) => { const x = new Date(`${iso}T12:00:00`); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };

// "Needs attention" panel: everything that is late, expiring or running low, in one place.
export default function AlertsPanel({ transactions, invoices, quotes, allowed, setTab }) {
  const [extra, setExtra] = useState({ items: [], moves: [], assets: [], jobs: [] });
  useEffect(() => {
    (async () => {
      const get = async (tab, table) => allowed.includes(tab) ? (await supabase.from(table).select("*")).data || [] : [];
      const [items, moves, assets, jobs] = await Promise.all([get("stock", "stock_items"), get("stock", "stock_moves"), get("assets", "assets"), get("jobs", "job_cards")]);
      setExtra({ items, moves, assets, jobs });
    })().catch(() => {});
  }, []);
  const today = todayISO(), soon = addDays(today, 7), soon30 = addDays(today, 30);
  const out = [];
  const od = (invoices || []).filter(i => i.status !== "paid" && i.dueDate < today);
  if (od.length) out.push({ tab: "invoices", color: COLORS.rust, title: `${od.length} overdue invoice${od.length > 1 ? "s" : ""}`, text: `${fmtMoney(od.reduce((s, i) => s + n(i.amount), 0))} outstanding – oldest: ${od.sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0].client}` });
  const qs = (quotes || []).filter(q => ["sent", "draft"].includes(q.status) && q.validUntil && q.validUntil >= today && q.validUntil <= soon);
  if (qs.length) out.push({ tab: "quotes", color: COLORS.brass, title: `${qs.length} quote${qs.length > 1 ? "s" : ""} expiring within 7 days`, text: "Follow up with the client: " + qs.slice(0, 3).map(q => q.client).join(", ") });
  const qe = (quotes || []).filter(q => q.status === "sent" && q.validUntil && q.validUntil < today);
  if (qe.length) out.push({ tab: "quotes", color: COLORS.textMute, title: `${qe.length} sent quote${qe.length > 1 ? "s" : ""} past the valid date`, text: "Mark them accepted or declined, or send a new one." });
  const un = allowed.includes("transactions") ? (transactions || []).filter(t => t.type === "expense" && !t.alloc_type) : [];
  if (un.length) out.push({ tab: "transactions", color: COLORS.rust, title: `${un.length} expense${un.length > 1 ? "s" : ""} not allocated to a job`, text: `${fmtMoney(un.reduce((s, t) => s + n(t.amount), 0))} – open Transactions > "Expenses not allocated to a job" and choose the project, quotation, invoice or job card.` });
  const have = {}; extra.moves.forEach(m => { have[m.item_id] = (have[m.item_id] || 0) + n(m.qty); });
  const low = extra.items.filter(i => n(i.min_qty) > 0 && (have[i.id] || 0) <= n(i.min_qty));
  if (low.length) out.push({ tab: "stock", color: COLORS.rust, title: `${low.length} stock item${low.length > 1 ? "s" : ""} low or out`, text: low.slice(0, 4).map(i => i.name).join(", ") + (low.length > 4 ? "…" : "") });
  const ao = extra.assets.filter(a => a.status !== "Retired" && a.next_service && a.next_service < today);
  const as = extra.assets.filter(a => a.status !== "Retired" && a.next_service && a.next_service >= today && a.next_service <= soon30);
  if (ao.length) out.push({ tab: "assets", color: COLORS.rust, title: `${ao.length} asset service${ao.length > 1 ? "s" : ""} overdue`, text: ao.slice(0, 4).map(a => a.name).join(", ") });
  if (as.length) out.push({ tab: "assets", color: COLORS.brass, title: `${as.length} asset service${as.length > 1 ? "s" : ""} due in 30 days`, text: as.slice(0, 4).map(a => `${a.name} (${a.next_service})`).join(", ") });
  const jl = extra.jobs.filter(j => j.due_date && j.due_date < today && !["Done", "Invoiced"].includes(j.status));
  if (jl.length) out.push({ tab: "jobs", color: COLORS.rust, title: `${jl.length} job card${jl.length > 1 ? "s" : ""} past the due date`, text: jl.slice(0, 4).map(j => j.number + " " + j.title).join(", ") });
  const jd = extra.jobs.filter(j => j.status === "Done");
  if (jd.length) out.push({ tab: "jobs", color: COLORS.green, title: `${jd.length} finished job${jd.length > 1 ? "s" : ""} not invoiced yet`, text: "Raise the invoice: " + jd.slice(0, 3).map(j => j.client_name || j.title).join(", ") });
  return (
    <Card>
      <SectionTitle>Needs attention</SectionTitle>
      {!out.length ? <div style={{ fontSize: 13, color: COLORS.green }}>✓ Nothing urgent. No overdue invoices, expiring quotes, low stock, overdue services or late jobs.</div> : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {out.map((a, i) => <div key={i} onClick={() => setTab && allowed.includes(a.tab) && setTab(a.tab)} style={{ borderLeft: `4px solid ${a.color}`, background: COLORS.paperDark, borderRadius: 8, padding: "8px 12px", cursor: "pointer" }}><div style={{ fontWeight: 700, fontSize: 13 }}>{a.title}</div><div style={{ fontSize: 12, color: COLORS.textMute }}>{a.text}</div></div>)}
        </div>
      )}
    </Card>
  );
}
