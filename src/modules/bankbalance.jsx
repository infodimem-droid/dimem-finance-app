import React, { useState, useEffect } from "react";
import { COLORS, Card, Button, Label, inputStyle, fmtMoney, todayISO } from "../ui.jsx";

// Bank balance = opening balance (at the opening date) + bank income - bank expenses dated on/after that date.
export function bankBalanceFor(transactions, openingBalance, openingDate) {
  const od = openingDate || "";
  return Number(openingBalance || 0) + (transactions || []).filter(t => t.method === "bank" && (!od || String(t.date) >= od))
    .reduce((s, t) => s + (t.type === "income" ? Number(t.amount) : -Number(t.amount)), 0);
}

export function BankBalanceCard({ transactions, openingBalance, openingDate, onSave, canEdit }) {
  const [open, setOpen] = useState(String(openingBalance ?? 0));
  const [date, setDate] = useState(openingDate || "2026-03-01");
  const [actual, setActual] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { setOpen(String(openingBalance ?? 0)); setDate(openingDate || "2026-03-01"); }, [openingBalance, openingDate]);
  const bal = bankBalanceFor(transactions, openingBalance, openingDate);
  const flows = d => (transactions || []).filter(t => t.method === "bank" && (!d || String(t.date) >= d)).reduce((s, t) => s + (t.type === "income" ? Number(t.amount) : -Number(t.amount)), 0);
  const num = v => parseFloat(String(v).replace(/\s/g, "").replace(",", "."));
  async function save() { const v = num(open); if (isNaN(v)) return setMsg("Enter the opening balance as a number."); await onSave({ opening_balance: v, opening_date: date || null }); setMsg("Saved."); setTimeout(() => setMsg(""), 3000); }
  async function match() { const a = num(actual); if (isNaN(a)) return setMsg("Enter your actual bank balance."); const v = Math.round((a - flows(date)) * 100) / 100; await onSave({ opening_balance: v, opening_date: date || null }); setActual(""); setMsg("Opening balance set to " + fmtMoney(v) + " so the app now shows your actual balance."); }
  return (
    <Card>
      <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div><Label>Bank balance now (FNB account)</Label><div style={{ fontSize: 28, fontWeight: 700, color: bal >= 0 ? COLORS.green : COLORS.rust }}>{fmtMoney(bal)}</div>
          <div style={{ fontSize: 12, color: COLORS.textMute }}>Opening balance + all bank income − bank expenses since {date || "the start"}</div></div>
        {canEdit && <>
          <div><Label>Opening balance (end of February)</Label><input className="ledger-input" style={{ ...inputStyle, width: 150 }} value={open} onChange={e => setOpen(e.target.value)} /></div>
          <div><Label>As at / start date</Label><input type="date" className="ledger-input" style={{ ...inputStyle, width: 150 }} value={date} onChange={e => setDate(e.target.value)} /></div>
          <Button onClick={save}>Save opening balance</Button>
          <div><Label>…or type your real bank balance today</Label><div style={{ display: "flex", gap: 6 }}><input className="ledger-input" style={{ ...inputStyle, width: 150 }} placeholder="e.g. 10037.00" value={actual} onChange={e => setActual(e.target.value)} /><Button variant="secondary" onClick={match}>Match it</Button></div></div>
        </>}
      </div>
      {msg && <div style={{ marginTop: 8, color: COLORS.textMain, fontSize: 13 }}>{msg}</div>}
    </Card>
  );
}
