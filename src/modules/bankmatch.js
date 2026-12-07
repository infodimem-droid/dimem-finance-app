// Matches a bank line to an invoice, purchase order or payroll record.
const n = v => { const x = parseFloat(String(v ?? "").replace(/\s/g, "").replace(",", ".")); return isFinite(x) ? x : 0; };
const tokens = s => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(" ").filter(t => t.length >= 3 && !["pty", "ltd", "the", "and", "cc", "construction", "payment", "paid", "from", "fnb", "app", "eft"].includes(t));
const hit = (desc, name) => { const d = String(desc || "").toLowerCase(); return tokens(name).some(t => d.includes(t)); };

export function matchBank(r, { invoices = [], pos = [], pay = [] }) {
  const amt = n(r.amount), desc = r.description || "";
  if (!(amt > 0) || !["income", "expense"].includes(r.direction)) return null;
  if (r.direction === "income") {
    const open = invoices.filter(i => i.status !== "paid" && Math.abs(n(i.amount) - amt) < 0.01);
    const best = open.filter(i => hit(desc, i.client)); const pick = best.length === 1 ? best[0] : open.length === 1 ? open[0] : null;
    if (pick) return { type: "invoice", id: pick.id, label: `Invoice ${pick.reference} – ${pick.client}`, alloc: { type: "invoice", id: pick.id, label: `${pick.reference} – ${pick.client}` }, confident: true };
    // part payment: same client mentioned, amount lower than the invoice
    const part = invoices.filter(i => i.status !== "paid" && n(i.amount) > amt && hit(desc, i.client));
    if (part.length === 1) return { type: "invoice_part", id: part[0].id, label: `Part payment? Invoice ${part[0].reference} – ${part[0].client} (${part[0].amount})`, alloc: { type: "invoice", id: part[0].id, label: `${part[0].reference} – ${part[0].client}` }, confident: false };
    return null;
  }
  const po = pos.filter(p => ["Ordered", "Received"].includes(p.status) && Math.abs(n(p.total) - amt) < 0.01);
  const pb = po.filter(p => hit(desc, p.supplier)); const pp = pb.length === 1 ? pb[0] : po.length === 1 ? po[0] : null;
  if (pp) return { type: "purchase_order", id: pp.id, label: `Purchase order ${pp.number} – ${pp.supplier}`, alloc: pp.project_id ? { type: "project", id: pp.project_id, label: pp.project_name || "Project" } : null, confident: !!pp.project_id };
  const pays = pay.filter(p => Math.abs(n(p.net) - amt) < 0.01 && hit(desc, p.employee_name));
  if (pays.length === 1) return { type: "payroll", id: pays[0].id, label: `Payroll – ${pays[0].employee_name} (${pays[0].period})`, alloc: { type: "overhead", id: null, label: "General overhead" }, confident: true };
  return null;
}
