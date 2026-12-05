import React, { useState, useEffect, useMemo, useCallback } from "react";
import { supabase } from "../supabaseClient";
import { COLORS, Card, SectionTitle, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, todayISO } from "../ui.jsx";
import { parseBankEmail, appsScript } from "../bankParse.js";
import { AllocPicker, allocComplete, AllocBadge, postTransaction, OVERHEAD } from "./alloc.jsx";

export function BankInboxModule({ projects, quotes, invoices, userEmail, catsIncome, catsExpense, reloadCategories, reloadTransactions, canEdit }) {
  const [rows, setRows] = useState([]);
  const [rules, setRules] = useState([]);
  const [token, setToken] = useState("");
  const [lastRecv, setLastRecv] = useState(null);
  const [view, setView] = useState("pending");
  const [edits, setEdits] = useState({});
  const [msg, setMsg] = useState("");
  const [rule, setRule] = useState({ keyword: "", type: "", category: "", auto_post: false, alloc_type: "" });
  const [newCat, setNewCat] = useState({ type: "expense", name: "" });
  const [test, setTest] = useState({ subject: "", body: "" });

  const load = useCallback(async () => {
    const [a, b, c] = await Promise.all([
      supabase.from("bank_inbox").select("*").order("tx_date", { ascending: false }).limit(500),
      supabase.from("category_rules").select("*").order("keyword"),
      supabase.from("bank_ingest").select("*").limit(1),
    ]);
    setRows(a.data || []); setRules(b.data || []);
    if (c.data && c.data[0]) { setToken(c.data[0].token); setLastRecv(c.data[0].last_received); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const flash = m => { setMsg(m); setTimeout(() => setMsg(""), 4000); };
  const val = (r, k) => (edits[r.id] && edits[r.id][k] !== undefined ? edits[r.id][k] : r[k] ?? "");
  const setE = (r, k, v) => setEdits(e => ({ ...e, [r.id]: { ...(e[r.id] || {}), [k]: v } }));
  const catsFor = t => (t === "income" ? catsIncome : catsExpense);

  async function post(r, remember) {
    const type = val(r, "direction"), amount = parseFloat(val(r, "amount")), date = val(r, "tx_date") || todayISO();
    const category = edits[r.id]?.category ?? (r.suggested_category || "");
    const description = val(r, "description");
    if (!["income", "expense"].includes(type)) return flash("Choose whether this is Income or Expense first.");
    if (!(amount > 0)) return flash("Enter the amount first.");
    if (!category) return flash("Choose a category first.");
    const alloc = edits[r.id]?.alloc !== undefined ? edits[r.id].alloc : (r.alloc_type ? { type: r.alloc_type, id: r.alloc_id, label: r.alloc_label } : null);
    if (type === "expense" && !allocComplete(alloc)) return flash("Choose the project, quotation, invoice or job card this expense belongs to (or General overhead).");
    const { data, error, jobCostError } = await postTransaction({ date, type, method: "bank", category, description, amount }, allocComplete(alloc) ? alloc : null, { projects, quotes, invoices }, userEmail);
    if (error) return flash("Could not post: " + error.message);
    if (jobCostError) flash("Posted, but the job cost line failed: " + jobCostError.message);
    await supabase.from("bank_inbox").update({ status: "posted", posted_tx: String(data?.id ?? ""), direction: type, amount, tx_date: date, description, suggested_category: category, alloc_type: alloc?.type || null, alloc_id: alloc?.id ? String(alloc.id) : null, alloc_label: alloc?.label || null }).eq("id", r.id);
    if (remember && description) {
      const kw = description.trim();
      if (!rules.some(x => x.keyword.toLowerCase() === kw.toLowerCase())) await supabase.from("category_rules").insert({ keyword: kw, type, category, auto_post: false, alloc_type: alloc?.type === "overhead" ? "overhead" : null });
    }
    flash("Posted to Transactions."); reloadTransactions && reloadTransactions(); load();
  }
  async function reject(r) { await supabase.from("bank_inbox").update({ status: "rejected" }).eq("id", r.id); load(); }
  async function restore(r) { await supabase.from("bank_inbox").update({ status: "pending" }).eq("id", r.id); load(); }
  async function addRule() {
    if (!rule.keyword.trim() || !rule.category) return flash("Enter a keyword and choose a category.");
    const { error } = await supabase.from("category_rules").insert({ keyword: rule.keyword.trim(), type: rule.type || null, category: rule.category, auto_post: rule.auto_post, alloc_type: rule.alloc_type || null });
    if (error) return flash(error.message);
    setRule({ keyword: "", type: "", category: "", auto_post: false, alloc_type: "" }); load();
  }
  async function patchRule(r, p) { await supabase.from("category_rules").update(p).eq("id", r.id); load(); }
  async function delRule(r) { if (window.confirm(`Delete rule "${r.keyword}"?`)) { await supabase.from("category_rules").delete().eq("id", r.id); load(); } }
  async function addCat() {
    const name = newCat.name.trim(); if (!name) return;
    const { error } = await supabase.from("custom_categories").insert({ type: newCat.type, name });
    if (error) return flash(error.message);
    setNewCat({ ...newCat, name: "" }); reloadCategories && reloadCategories(); flash("Category added.");
  }
  async function reapply() {
    let n = 0;
    for (const r of rows.filter(x => x.status === "pending" && !x.suggested_category)) {
      const m = rules.filter(x => x.active && (!x.type || x.type === r.direction) && (r.description || "").toLowerCase().includes(x.keyword.toLowerCase())).sort((a, b) => b.keyword.length - a.keyword.length)[0];
      if (m) { await supabase.from("bank_inbox").update({ suggested_category: m.category }).eq("id", r.id); n++; }
    }
    flash(n + " item(s) categorised from your rules."); load();
  }

  const shown = rows.filter(r => r.status === view);
  const pendingCount = rows.filter(r => r.status === "pending").length;
  const parsed = useMemo(() => (test.body || test.subject ? parseBankEmail(test.subject, test.body, new Date().toISOString()) : null), [test]);
  const url = (supabase.supabaseUrl || import.meta.env.VITE_SUPABASE_URL || "");
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY || "";
  const script = appsScript({ url, key, token });

  return (
    <div>
      <SectionTitle>Bank Inbox</SectionTitle>
      {msg && <div style={{ background: COLORS.warnSoft, color: COLORS.textMain, padding: "8px 12px", borderRadius: 6, marginBottom: 12 }}>{msg}</div>}
      <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
        {[["pending", `To review (${pendingCount})`], ["posted", "Posted"], ["rejected", "Ignored"], ["rules", "Category rules"], ["setup", "Setup / test"]].map(([k, l]) => (
          <Button key={k} variant={view === k ? "primary" : "secondary"} onClick={() => setView(k)}>{l}</Button>
        ))}
        <span style={{ color: COLORS.textMute, fontSize: 12 }}>{lastRecv ? "Last e-mail received " + new Date(lastRecv).toLocaleString() : "No e-mail received yet"}</span>
      </div>

      {["pending", "posted", "rejected"].includes(view) && (
        <Card>
          {view === "pending" && canEdit && <div style={{ marginBottom: 10 }}><Button variant="secondary" onClick={reapply}>Re-apply my rules to uncategorised items</Button></div>}
          {shown.length === 0 ? <div style={{ color: COLORS.textMute, padding: 12 }}>{view === "pending" ? "Nothing waiting. New bank e-mails will appear here." : "Nothing here."}</div> : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr><Th>Date</Th><Th>Type</Th><Th>Description</Th><Th align="right">Amount</Th><Th>Category</Th><Th>Allocate to</Th><Th>{""}</Th></tr></thead>
                <tbody>
                  {shown.map(r => {
                    const t = val(r, "direction");
                    const cat = edits[r.id]?.category ?? (r.suggested_category || "");
                    return (
                      <tr key={r.id}>
                        <Td>{view === "pending" && canEdit ? <input type="date" className="ledger-input" style={{ ...inputStyle, width: 140 }} value={val(r, "tx_date")} onChange={e => setE(r, "tx_date", e.target.value)} /> : r.tx_date}</Td>
                        <Td>{view === "pending" && canEdit ? (
                          <select className="ledger-input" style={{ ...inputStyle, width: 110 }} value={t} onChange={e => { setE(r, "direction", e.target.value); setE(r, "category", ""); }}>
                            <option value="">Choose…</option><option value="income">Income</option><option value="expense">Expense</option></select>
                        ) : <Badge color={t === "income" ? COLORS.green : COLORS.rust}>{t || "?"}</Badge>}</Td>
                        <Td>{view === "pending" && canEdit ? <input className="ledger-input" style={{ ...inputStyle, minWidth: 180 }} value={val(r, "description")} onChange={e => setE(r, "description", e.target.value)} /> : r.description}
                          {r.possible_duplicate && <div><Badge color={COLORS.rust}>possible duplicate</Badge></div>}</Td>
                        <Td align="right">{view === "pending" && canEdit ? <input className="ledger-input" style={{ ...inputStyle, width: 110, textAlign: "right" }} value={val(r, "amount")} onChange={e => setE(r, "amount", e.target.value.replace(",", "."))} /> : fmtMoney(r.amount)}</Td>
                        <Td>{view === "pending" && canEdit ? (
                          <select className="ledger-input" style={{ ...inputStyle, width: 160 }} value={cat} onChange={e => setE(r, "category", e.target.value)}>
                            <option value="">Choose…</option>{catsFor(t).map(c => <option key={c}>{c}</option>)}
                            {cat && !catsFor(t).includes(cat) && <option>{cat}</option>}</select>
                        ) : r.suggested_category}</Td>
                        <Td>{view === "pending" && canEdit ? (t === "expense" || t === "income" ? <AllocPicker value={edits[r.id]?.alloc !== undefined ? edits[r.id].alloc : (r.alloc_type ? { type: r.alloc_type, id: r.alloc_id, label: r.alloc_label } : null)} onChange={a => setE(r, "alloc", a)} ctx={{ projects, quotes, invoices }} allowNone={t === "income"} width={140} /> : "—") : <AllocBadge tx={{ type: r.direction, alloc_type: r.alloc_type, alloc_label: r.alloc_label }} />}</Td>
                        <Td>
                          {view === "pending" && canEdit && <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <Button onClick={() => post(r, false)}>Post</Button>
                            <Button variant="secondary" onClick={() => post(r, true)} title="Post and create a rule so the next one is categorised automatically">Post + remember</Button>
                            <Button variant="secondary" onClick={() => reject(r)}>Ignore</Button></div>}
                          {view === "rejected" && canEdit && <Button variant="secondary" onClick={() => restore(r)}>Restore</Button>}
                        </Td>
                      </tr>);
                  })}
                </tbody>
              </table>
            </div>)}
        </Card>
      )}

      {view === "rules" && (
        <div style={{ display: "grid", gap: 16 }}>
          <Card>
            <div style={{ color: COLORS.textMute, fontSize: 13, marginBottom: 10 }}>When a bank description contains the keyword, the category is filled in for you. Tick "post automatically" only for items you fully trust (e.g. your rent debit order, with allocation set to General overhead) — they then go straight into Transactions without review. Expenses for a specific job always need you to choose the job.</div>
            {canEdit && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 14 }}>
              <div><Label>Keyword</Label><input className="ledger-input" style={inputStyle} value={rule.keyword} onChange={e => setRule({ ...rule, keyword: e.target.value })} placeholder="e.g. ENGEN" /></div>
              <div><Label>Type</Label><select className="ledger-input" style={inputStyle} value={rule.type} onChange={e => setRule({ ...rule, type: e.target.value, category: "" })}><option value="">Either</option><option value="income">Income</option><option value="expense">Expense</option></select></div>
              <div><Label>Category</Label><select className="ledger-input" style={inputStyle} value={rule.category} onChange={e => setRule({ ...rule, category: e.target.value })}><option value="">Choose…</option>
                {(rule.type ? catsFor(rule.type) : [...catsIncome, ...catsExpense]).map(c => <option key={c}>{c}</option>)}</select></div>
              <div><Label>Allocation</Label><select className="ledger-input" style={inputStyle} value={rule.alloc_type} onChange={e => setRule({ ...rule, alloc_type: e.target.value })}><option value="">Ask me each time</option><option value="overhead">General overhead</option></select></div>
              <label style={{ display: "flex", gap: 6, alignItems: "center", color: COLORS.textMain }}><input type="checkbox" checked={rule.auto_post} onChange={e => setRule({ ...rule, auto_post: e.target.checked })} /> post automatically</label>
              <Button onClick={addRule}>Add rule</Button>
            </div>}
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><Th>Keyword</Th><Th>Type</Th><Th>Category</Th><Th>Allocation</Th><Th>Auto-post</Th><Th>Active</Th><Th>{""}</Th></tr></thead>
              <tbody>{rules.length === 0 && <tr><Td colSpan={6}>No rules yet.</Td></tr>}
                {rules.map(r => (
                  <tr key={r.id}><Td>{r.keyword}</Td><Td>{r.type || "either"}</Td>
                    <Td>{canEdit ? <select className="ledger-input" style={inputStyle} value={r.category} onChange={e => patchRule(r, { category: e.target.value })}>
                      {[...new Set([r.category, ...(r.type ? catsFor(r.type) : [...catsIncome, ...catsExpense])])].map(c => <option key={c}>{c}</option>)}</select> : r.category}</Td>
                    <Td>{r.alloc_type === "overhead" ? "General overhead" : "ask me"}</Td>
                    <Td><input type="checkbox" disabled={!canEdit} checked={r.auto_post} onChange={e => patchRule(r, { auto_post: e.target.checked })} /></Td>
                    <Td><input type="checkbox" disabled={!canEdit} checked={r.active} onChange={e => patchRule(r, { active: e.target.checked })} /></Td>
                    <Td>{canEdit && <Button variant="secondary" onClick={() => delRule(r)}>Delete</Button>}</Td></tr>))}</tbody>
            </table>
          </Card>
          {canEdit && <Card>
            <Label>Add your own category (appears everywhere in the app)</Label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <select className="ledger-input" style={inputStyle} value={newCat.type} onChange={e => setNewCat({ ...newCat, type: e.target.value })}><option value="expense">Expense</option><option value="income">Income</option></select>
              <input className="ledger-input" style={inputStyle} value={newCat.name} onChange={e => setNewCat({ ...newCat, name: e.target.value })} placeholder="e.g. Fuel" />
              <Button onClick={addCat}>Add category</Button>
            </div>
          </Card>}
        </div>
      )}

      {view === "setup" && (
        <div style={{ display: "grid", gap: 16 }}>
          <Card>
            <Label>1. Test the e-mail reader</Label>
            <div style={{ color: COLORS.textMute, fontSize: 13, marginBottom: 8 }}>Paste the subject and text of one of your bank notification e-mails (you may blank out account numbers) to see what the app understands.</div>
            <input className="ledger-input" style={{ ...inputStyle, marginBottom: 8 }} placeholder="Subject" value={test.subject} onChange={e => setTest({ ...test, subject: e.target.value })} />
            <textarea className="ledger-input" style={{ ...inputStyle, minHeight: 110 }} placeholder="E-mail text" value={test.body} onChange={e => setTest({ ...test, body: e.target.value })} />
            {parsed && <div style={{ marginTop: 10, color: COLORS.textMain }}>
              Type: <b>{parsed.direction || "not understood"}</b> · Amount: <b>{parsed.amount != null ? fmtMoney(parsed.amount) : "not found"}</b> · Description: <b>{parsed.description || "—"}</b> · Date: <b>{parsed.date || "e-mail date"}</b> · Balance: <b>{parsed.balance != null ? fmtMoney(parsed.balance) : "—"}</b></div>}
          </Card>
          <Card>
            <Label>2. Put this script in the mailbox that receives the bank e-mails</Label>
            <ol style={{ color: COLORS.textMain, lineHeight: 1.7, paddingLeft: 20, margin: "6px 0 10px" }}>
              <li>Open <b>script.google.com</b> while signed in to that Gmail mailbox → New project.</li>
              <li>Delete the sample code, paste the script below, and check that the SEARCH line holds the address the bank sends from (FNB: inContact@fnb.co.za).</li>
              <li>Press Run once and accept the permissions. Then click the clock icon (Triggers) → Add trigger → function <b>run</b> → time-driven → every 5 minutes.</li>
              <li>If the bank e-mails go to a different mailbox, set that mailbox to forward them to this Gmail, or run the script there.</li>
            </ol>
            <textarea readOnly className="ledger-input" style={{ ...inputStyle, minHeight: 220, fontFamily: "monospace", fontSize: 12 }} value={script} onFocus={e => e.target.select()} />
            <div style={{ marginTop: 8 }}><Button variant="secondary" onClick={() => { navigator.clipboard && navigator.clipboard.writeText(script); flash("Script copied."); }}>Copy script</Button></div>
            <div style={{ color: COLORS.textMute, fontSize: 12, marginTop: 8 }}>The secret code inside this script lets it add lines to this inbox only. Keep the script private.</div>
          </Card>
        </div>
      )}
    </div>
  );
}
