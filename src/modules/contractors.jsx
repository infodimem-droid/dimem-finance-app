import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { COLORS, Card, SectionTitle, StatBlock, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, todayISO, downloadCSV, stable} from "../ui.jsx";

const CONTRACT_STATUSES = ["Not Started", "In Progress", "Completed", "On Hold", "Cancelled"];
const STATUS_COLOR = { "Not Started": COLORS.textMute, "In Progress": COLORS.brass, Completed: COLORS.green, "On Hold": COLORS.rust, Cancelled: COLORS.textMute };
const KIND_LABEL = { payment: "Payment", variation: "Variation (+)", retention_release: "Retention release" };
const n = v => Number(v) || 0;

// Balances for one contract from its payment rows
export function contractFigures(contract, payments) {
  const mine = payments.filter(p => p.contract_id === contract.id);
  const sum = (k, f) => mine.filter(p => p.kind === k).reduce((s, p) => s + n(p[f]), 0);
  const variations = sum("variation", "amount");
  const revised = n(contract.contract_value) + variations;
  const gross = sum("payment", "amount");
  const withheld = sum("payment", "retention");
  const released = sum("retention_release", "amount");
  const cashPaid = gross - withheld + released;
  return { variations, revised, gross, withheld, released, cashPaid, retentionHeld: withheld - released, balance: revised - gross, pct: revised ? (gross / revised) * 100 : 0, mine };
}

export default function ContractorsModule({ projects, addTransaction, canEdit = true }) {
  const [contractors, setContractors] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [payments, setPayments] = useState([]);
  const [view, setView] = useState("contracts");
  const [openId, setOpenId] = useState(null);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editContract, setEditContract] = useState(null);
  const [editContractor, setEditContractor] = useState(null);

  async function load() {
    const [a, b, c] = await Promise.all([
      supabase.from("contractors").select("*").order("name"),
      supabase.from("contractor_contracts").select("*").order("created_at", { ascending: false }),
      supabase.from("contractor_payments").select("*").order("payment_date", { ascending: false, nullsFirst: false }),
    ]);
    const err = a.error || b.error || c.error;
    if (err) setMsg("Could not load contractor data: " + err.message + " — has the Phase 1 SQL been run?");
    else { setContractors(a.data); setContracts(b.data); setPayments(c.data); }
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  const byContractor = id => contractors.find(c => c.id === id);
  const figs = useMemo(() => Object.fromEntries(contracts.map(c => [c.id, contractFigures(c, payments)])), [contracts, payments]);
  const totals = useMemo(() => {
    const f = Object.values(figs);
    const s = k => f.reduce((a, x) => a + x[k], 0);
    return { value: s("revised"), paid: s("gross"), balance: s("balance"), retention: s("retentionHeld"), cash: s("cashPaid") };
  }, [figs]);

  async function run(promise, okMsg) {
    const { error } = await promise;
    if (error) { setMsg("Failed: " + error.message); return false; }
    if (okMsg) setMsg(okMsg);
    await load();
    return true;
  }

  async function saveContractor(c) {
    const row = { name: c.name.trim(), trade: c.trade || "", contact: c.contact || "", phone: c.phone || "", email: c.email || "", vat_number: c.vat_number || "", bank_details: c.bank_details || "", status: c.status || "Active", rating: c.rating ? Number(c.rating) : null, notes: c.notes || "" };
    if (!row.name) return;
    const ok = await run(c.id ? supabase.from("contractors").update(row).eq("id", c.id) : supabase.from("contractors").insert(row), "Contractor saved.");
    if (ok) setEditContractor(null);
  }
  async function deleteContractor(c) {
    if (!window.confirm(`Delete ${c.name} and ALL their contracts and payments?`)) return;
    await run(supabase.from("contractors").delete().eq("id", c.id), "Contractor deleted.");
  }
  async function saveContract(c) {
    const row = { contractor_id: c.contractor_id, project_id: c.project_id || null, code: c.code || "", description: c.description.trim(), client_name: c.client_name || "", quote_ref: c.quote_ref || "", contract_value: n(c.contract_value), retention_pct: n(c.retention_pct), status: c.status };
    if (!row.contractor_id || !row.description) { setMsg("Choose a contractor and enter a description."); return; }
    const ok = await run(c.id ? supabase.from("contractor_contracts").update(row).eq("id", c.id) : supabase.from("contractor_contracts").insert(row), "Contract saved.");
    if (ok) setEditContract(null);
  }
  async function deleteContract(c) {
    if (!window.confirm(`Delete contract "${c.description}" and its payments?`)) return;
    await run(supabase.from("contractor_contracts").delete().eq("id", c.id), "Contract deleted.");
  }
  async function addPayment(contract, p) {
    const amount = n(p.amount);
    if (amount <= 0) { setMsg("Enter an amount."); return false; }
    const row = { contract_id: contract.id, kind: p.kind, payment_date: p.payment_date || null, amount, retention: p.kind === "payment" ? n(p.retention) : 0, method: p.method, reference: p.reference || "", note: p.note || "" };
    const ok = await run(supabase.from("contractor_payments").insert(row));
    if (ok && p.recordExpense && p.kind !== "variation" && addTransaction) {
      const who = byContractor(contract.contractor_id)?.name || "Contractor";
      await addTransaction({ date: p.payment_date || todayISO(), type: "expense", method: p.method, category: "Contractors", description: `${who} – ${contract.description}${p.reference ? " (" + p.reference + ")" : ""}`, amount: row.amount - row.retention + (p.kind === "retention_release" ? row.retention : 0) });
    }
    if (ok) setMsg("Saved." + (p.recordExpense && p.kind !== "variation" ? " Also recorded in Transactions." : ""));
    return ok;
  }
  async function deletePayment(p) {
    if (!window.confirm("Delete this entry? (A matching expense in Transactions is NOT removed.)")) return;
    await run(supabase.from("contractor_payments").delete().eq("id", p.id));
  }

  async function importSeed() {
    if (!window.confirm("Import the Dieudonné project list and payment log from your Excel tracker?")) return;
    const { default: seed } = await import("../data/contractorSeed.json");
    setMsg("Importing…");
    let contractor = contractors.find(c => /dieudonn/i.test(c.name));
    if (!contractor) {
      const { data, error } = await supabase.from("contractors").insert({ name: "Dieudonné", trade: "Fabrication / installation" }).select().single();
      if (error) { setMsg("Import failed: " + error.message); return; }
      contractor = data;
    }
    const idByCode = {};
    for (const p of seed.projects) {
      const { data, error } = await supabase.from("contractor_contracts").insert({ contractor_id: contractor.id, code: p.code, description: p.name, client_name: p.client, contract_value: p.value, status: p.status || "In Progress" }).select().single();
      if (error) { setMsg("Import failed: " + error.message); return; }
      idByCode[p.code] = data.id;
    }
    const extra = [
      { code: "PRJ-002", amount: 350, ref: "P1" },
      { code: "PRJ-003", amount: 350, ref: "P1" },
    ];
    const rows = [
      ...seed.payments.map(p => ({ contract_id: idByCode[p.code], kind: "payment", payment_date: p.date, amount: p.amount, method: "bank", reference: p.ref, note: `${p.desc} — ${p.source}` })),
      ...extra.map(e => ({ contract_id: idByCode[e.code], kind: "payment", payment_date: null, amount: e.amount, method: "bank", reference: e.ref, note: "From Excel tracker (date not recorded)" })),
    ].filter(r => r.contract_id);
    const { error } = await supabase.from("contractor_payments").insert(rows);
    if (error) setMsg("Payments import failed: " + error.message);
    else setMsg(`Imported ${seed.projects.length} contracts and ${rows.length} payments. Check the figures against your Excel tracker.`);
    await load();
  }

  function exportCsv() {
    const rows = [["Contractor", "Code", "Contract", "Client", "Status", "Contract value", "Variations", "Revised value", "Certified/paid", "Retention held", "Balance due", "% paid"]];
    contracts.forEach(c => { const f = figs[c.id]; rows.push([byContractor(c.contractor_id)?.name || "", c.code, c.description, c.client_name, c.status, n(c.contract_value).toFixed(2), f.variations.toFixed(2), f.revised.toFixed(2), f.gross.toFixed(2), f.retentionHeld.toFixed(2), f.balance.toFixed(2), f.pct.toFixed(0) + "%"]); });
    downloadCSV("contractor-summary.csv", rows);
  }
  function exportPayments() {
    const rows = [["Date", "Contractor", "Contract", "Type", "Amount", "Retention withheld", "Method", "Reference", "Note"]];
    payments.forEach(p => { const c = contracts.find(x => x.id === p.contract_id); rows.push([p.payment_date || "", byContractor(c?.contractor_id)?.name || "", c?.description || "", KIND_LABEL[p.kind], n(p.amount).toFixed(2), n(p.retention).toFixed(2), p.method, p.reference, p.note]); });
    downloadCSV("contractor-payments.csv", rows);
  }

  if (loading) return <Card>Loading contractors…</Card>;

  const tabs = [["contracts", "Contracts & payments"], ["register", "Contractor register"]];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {tabs.map(([k, l]) => <button key={k} onClick={() => setView(k)} className="ledger-btn" style={{ border: `1px solid ${view === k ? COLORS.brass : COLORS.line}`, background: view === k ? COLORS.brass : "transparent", color: view === k ? COLORS.onAccent : COLORS.ink, borderRadius: 18, padding: "6px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>{l}</button>)}
      </div>
      {msg && <div style={{ background: COLORS.greenSoft, border: `1px solid ${COLORS.green}`, borderRadius: 6, padding: "8px 12px", fontSize: 13, display: "flex", justifyContent: "space-between" }}><span>{msg}</span><button onClick={() => setMsg(null)} style={{ border: 0, background: "none", cursor: "pointer" }}>✕</button></div>}

      {view === "contracts" && (
        <>
          <Card>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 24 }}>
              <StatBlock label="Total contract value" value={fmtMoney(totals.value)} />
              <StatBlock label="Paid / certified" value={fmtMoney(totals.paid)} color={COLORS.green} />
              <StatBlock label="Balance due" value={fmtMoney(totals.balance)} color={totals.balance > 0 ? COLORS.brass : COLORS.green} />
              <StatBlock label="Retention held" value={fmtMoney(totals.retention)} />
            </div>
          </Card>

          {editContract && <ContractForm c={editContract} setC={setEditContract} contractors={contractors} projects={projects} onSave={saveContract} onCancel={() => setEditContract(null)} />}

          <Card>
            <SectionTitle right={<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {canEdit && <Button onClick={() => { if (!contractors.length) { setMsg("Add a contractor first (Contractor register tab)."); return; } setEditContract({ contractor_id: contractors[0].id, description: "", client_name: "", code: "", quote_ref: "", contract_value: 0, retention_pct: 0, status: "In Progress", project_id: "" }); }}>+ New contract</Button>}
              <Button variant="secondary" onClick={exportCsv}>Export CSV</Button><Button variant="secondary" onClick={exportPayments}>Payments CSV</Button>
            </div>}>Contracts</SectionTitle>
            {!contractors.length && canEdit && <div style={{ fontSize: 13, marginBottom: 12 }}>Nothing here yet. <Button variant="secondary" onClick={importSeed}>Import Dieudonné data from my Excel tracker</Button></div>}
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr><Th>Contract</Th><Th>Contractor</Th><Th>Status</Th><Th right>Value</Th><Th right>Paid</Th><Th right>Balance</Th><Th right>%</Th><Th></Th></tr></thead>
                <tbody>
                  {contracts.map(c => {
                    const f = figs[c.id], open = openId === c.id;
                    return (
                      <React.Fragment key={c.id}>
                        <tr>
                          <Td><a href="#open" onClick={e => { e.preventDefault(); setOpenId(open ? null : c.id); }} style={{ color: COLORS.brass, fontWeight: 600 }}>{c.code ? c.code + " · " : ""}{c.description}</a><br /><small style={{ color: COLORS.textMute }}>{c.client_name}</small></Td>
                          <Td>{byContractor(c.contractor_id)?.name}</Td>
                          <Td><Badge color={STATUS_COLOR[c.status]}>{c.status}</Badge></Td>
                          <Td right>{fmtMoney(f.revised)}</Td><Td right>{fmtMoney(f.gross)}</Td>
                          <Td right><span style={{ color: f.balance > 0 ? COLORS.rust : COLORS.green }}>{fmtMoney(f.balance)}</span></Td>
                          <Td right>{f.pct.toFixed(0)}%</Td>
                          <Td style={{ whiteSpace: "nowrap" }}>
                            <Button variant="secondary" style={{ padding: "3px 10px", marginRight: 6 }} onClick={() => setOpenId(open ? null : c.id)}>{open ? "Close" : "Payments"}</Button>
                            {canEdit && <><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 6 }} onClick={() => setEditContract({ ...c, project_id: c.project_id || "" })}>Edit</Button><Button variant="danger" style={{ padding: "3px 10px" }} onClick={() => deleteContract(c)}>✕</Button></>}
                          </Td>
                        </tr>
                        {open && <tr><td colSpan={8} style={{ background: COLORS.paperDark, padding: 14 }}><ContractDetail contract={c} f={f} onAdd={p => addPayment(c, p)} onDelete={deletePayment} canEdit={canEdit} /></td></tr>}
                      </React.Fragment>
                    );
                  })}
                  {!contracts.length && <tr><Td><span style={{ color: COLORS.textMute }}>No contracts yet.</span></Td></tr>}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {view === "register" && (
        <>
          {editContractor && <ContractorForm c={editContractor} setC={setEditContractor} onSave={saveContractor} onCancel={() => setEditContractor(null)} />}
          <Card>
            <SectionTitle right={canEdit && <Button onClick={() => setEditContractor({ name: "", trade: "", contact: "", phone: "", email: "", vat_number: "", bank_details: "", status: "Active", rating: "", notes: "" })}>+ New contractor</Button>}>Contractor register</SectionTitle>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr><Th>Name</Th><Th>Trade</Th><Th>Contact</Th><Th>Status</Th><Th>Rating</Th><Th right>Contracts</Th><Th right>Balance due</Th><Th></Th></tr></thead>
                <tbody>
                  {contractors.map(c => {
                    const mine = contracts.filter(x => x.contractor_id === c.id);
                    const bal = mine.reduce((s, x) => s + figs[x.id].balance, 0);
                    return (
                      <tr key={c.id}>
                        <Td><b>{c.name}</b><br /><small style={{ color: COLORS.textMute }}>{c.vat_number ? "VAT " + c.vat_number : ""}</small></Td><Td>{c.trade}</Td>
                        <Td>{c.contact}<br /><small style={{ color: COLORS.textMute }}>{c.phone} {c.email}</small></Td>
                        <Td><Badge color={c.status === "Active" ? COLORS.green : COLORS.textMute}>{c.status}</Badge></Td>
                        <Td>{c.rating ? "★".repeat(c.rating) + "☆".repeat(5 - c.rating) : "—"}</Td>
                        <Td right>{mine.length}</Td><Td right>{fmtMoney(bal)}</Td>
                        <Td style={{ whiteSpace: "nowrap" }}>{canEdit && <><Button variant="secondary" style={{ padding: "3px 10px", marginRight: 6 }} onClick={() => setEditContractor({ ...c, rating: c.rating || "" })}>Edit</Button><Button variant="danger" style={{ padding: "3px 10px" }} onClick={() => deleteContractor(c)}>✕</Button></>}</Td>
                      </tr>
                    );
                  })}
                  {!contractors.length && <tr><Td><span style={{ color: COLORS.textMute }}>No contractors yet.</span></Td></tr>}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function ContractForm({ c, setC, contractors, projects, onSave, onCancel }) {
  const F = stable("contractors.jsx:F:237", ({ label, f, type, children, w = 180 }) => (
    <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label>{children || <input type={type || "text"} step="any" style={inputStyle} value={c[f] ?? ""} onChange={e => setC({ ...c, [f]: e.target.value })} />}</div>
  ));
  return (
    <Card>
      <SectionTitle>{c.id ? "Edit contract" : "New contract"}</SectionTitle>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <F label="Contractor"><select style={inputStyle} value={c.contractor_id} onChange={e => setC({ ...c, contractor_id: e.target.value })}>{contractors.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></F>
        <F label="Reference / code" f="code" w={120} />
        <F label="Work / description" f="description" w={260} />
        <F label="Client (our client)" f="client_name" />
        <F label="Linked project"><select style={inputStyle} value={c.project_id} onChange={e => setC({ ...c, project_id: e.target.value })}><option value="">— none —</option>{(projects || []).map(p => <option key={p.id} value={p.id}>{p.code ? p.code + " · " : ""}{p.name}</option>)}</select></F>
        <F label="Contract value (R)" f="contract_value" type="number" w={140} />
        <F label="Retention %" f="retention_pct" type="number" w={110} />
        <F label="Contractor quote ref" f="quote_ref" w={140} />
        <F label="Status"><select style={inputStyle} value={c.status} onChange={e => setC({ ...c, status: e.target.value })}>{CONTRACT_STATUSES.map(s => <option key={s}>{s}</option>)}</select></F>
      </div>
      <div style={{ height: 12 }} /><div style={{ display: "flex", gap: 8 }}><Button onClick={() => onSave(c)}>Save contract</Button><Button variant="secondary" onClick={onCancel}>Cancel</Button></div>
    </Card>
  );
}

function ContractorForm({ c, setC, onSave, onCancel }) {
  const F = stable("contractors.jsx:F:260", ({ label, f, type, w = 180, area }) => (
    <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label>{area ? <textarea style={{ ...inputStyle, minHeight: 60 }} value={c[f] ?? ""} onChange={e => setC({ ...c, [f]: e.target.value })} /> : <input type={type || "text"} style={inputStyle} value={c[f] ?? ""} onChange={e => setC({ ...c, [f]: e.target.value })} />}</div>
  ));
  return (
    <Card>
      <SectionTitle>{c.id ? "Edit contractor" : "New contractor"}</SectionTitle>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <F label="Name" f="name" /><F label="Trade / speciality" f="trade" /><F label="Contact person" f="contact" /><F label="Phone" f="phone" /><F label="Email" f="email" /><F label="VAT number" f="vat_number" />
        <div style={{ flex: "1 1 140px" }}><Label>Status</Label><select style={inputStyle} value={c.status} onChange={e => setC({ ...c, status: e.target.value })}><option>Active</option><option>Inactive</option><option>Blacklisted</option></select></div>
        <div style={{ flex: "1 1 140px" }}><Label>Rating (quality / reliability)</Label><select style={inputStyle} value={c.rating} onChange={e => setC({ ...c, rating: e.target.value })}><option value="">Not rated</option>{[1, 2, 3, 4, 5].map(i => <option key={i} value={i}>{i} ★</option>)}</select></div>
        <F label="Bank details" f="bank_details" area w={260} /><F label="Notes" f="notes" area w={260} />
      </div>
      <div style={{ height: 12 }} /><div style={{ display: "flex", gap: 8 }}><Button onClick={() => onSave(c)}>Save contractor</Button><Button variant="secondary" onClick={onCancel}>Cancel</Button></div>
    </Card>
  );
}

function ContractDetail({ contract, f, onAdd, onDelete, canEdit }) {
  const blank = { kind: "payment", payment_date: todayISO(), amount: "", retention: "", method: "bank", reference: "", note: "", recordExpense: true };
  const [p, setP] = useState(blank);
  const setAmount = v => setP(x => ({ ...x, amount: v, retention: x.kind === "payment" && n(contract.retention_pct) ? (n(v) * n(contract.retention_pct) / 100).toFixed(2) : x.retention }));
  const F = stable("contractors.jsx:F:281", ({ label, children, w = 130 }) => <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label>{children}</div>);
  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 24, marginBottom: 12 }}>
        <StatBlock label="Original value" value={fmtMoney(contract.contract_value)} /><StatBlock label="Variations" value={fmtMoney(f.variations)} /><StatBlock label="Revised value" value={fmtMoney(f.revised)} />
        <StatBlock label="Paid / certified" value={fmtMoney(f.gross)} color={COLORS.green} /><StatBlock label="Retention held" value={fmtMoney(f.retentionHeld)} /><StatBlock label="Balance due" value={fmtMoney(f.balance)} color={f.balance > 0 ? COLORS.rust : COLORS.green} />
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse", background: COLORS.paperCard }}>
        <thead><tr><Th>Date</Th><Th>Type</Th><Th right>Amount</Th><Th right>Retention</Th><Th>Method</Th><Th>Reference / note</Th><Th></Th></tr></thead>
        <tbody>
          {f.mine.map(x => (
            <tr key={x.id}><Td><span className="ledger-mono">{x.payment_date || "—"}</span></Td><Td>{KIND_LABEL[x.kind]}</Td><Td right>{fmtMoney(x.amount)}</Td><Td right>{n(x.retention) ? fmtMoney(x.retention) : ""}</Td><Td>{x.method}</Td><Td>{x.reference}<br /><small style={{ color: COLORS.textMute }}>{x.note}</small></Td><Td>{canEdit && <button onClick={() => onDelete(x)} style={{ border: 0, background: "none", cursor: "pointer", color: COLORS.rust }}>✕</button>}</Td></tr>
          ))}
          {!f.mine.length && <tr><Td><span style={{ color: COLORS.textMute }}>No payments recorded yet.</span></Td></tr>}
        </tbody>
      </table>
      {canEdit && (
        <div style={{ marginTop: 14 }}>
          <div className="ledger-serif" style={{ fontWeight: 600, marginBottom: 8 }}>Record an entry</div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
            <F label="Type"><select style={inputStyle} value={p.kind} onChange={e => setP({ ...p, kind: e.target.value, retention: "" })}>{Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
            <F label="Date"><input type="date" style={inputStyle} value={p.payment_date} onChange={e => setP({ ...p, payment_date: e.target.value })} /></F>
            <F label="Amount (R)"><input type="number" step="any" style={inputStyle} value={p.amount} onChange={e => setAmount(e.target.value)} /></F>
            {p.kind === "payment" && <F label="Retention withheld"><input type="number" step="any" style={inputStyle} value={p.retention} onChange={e => setP({ ...p, retention: e.target.value })} /></F>}
            <F label="Method"><select style={inputStyle} value={p.method} onChange={e => setP({ ...p, method: e.target.value })}><option value="bank">Bank</option><option value="cash">Cash</option></select></F>
            <F label="Reference" w={150}><input style={inputStyle} value={p.reference} onChange={e => setP({ ...p, reference: e.target.value })} /></F>
            <F label="Note" w={180}><input style={inputStyle} value={p.note} onChange={e => setP({ ...p, note: e.target.value })} /></F>
          </div>
          <div style={{ display: "flex", gap: 14, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
            {p.kind !== "variation" && <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={p.recordExpense} onChange={e => setP({ ...p, recordExpense: e.target.checked })} />Also record as an expense in Transactions (category “Contractors”)</label>}
            <Button onClick={async () => { if (await onAdd(p)) setP(blank); }}>Add entry</Button>
          </div>
        </div>
      )}
    </div>
  );
}
