import React, { useState } from "react";
import { supabase } from "../supabaseClient";
import { COLORS, Card, SectionTitle, StatBlock, Button, Label, Badge, Th, Td, inputStyle, fmtMoney, todayISO, toNum, uid, stable} from "../ui.jsx";
import { ITEM_CATALOG, KIND_LABEL } from "./payrollCalc.js";

const n = toNum;
export const CATEGORIES = { "Permanent Employee": "Permanent Employee", "Temporary/project-based Employee": "Temporary/project-based Employee", "Casual Employee": "Casual Employee" };
export const PAY_TYPES = { monthly: "Monthly salary", daily: "Daily rate", hourly: "Hourly rate" };
const PAYE_MODES = { none: "No PAYE (below tax threshold)", auto: "Calculate PAYE automatically", manual: "Fixed PAYE amount" };
const AGE_GROUPS = { under65: "Under 65", over65: "65 and older", over75: "75 and older" };
const ID_TYPES = { rsa: "South African ID", passport: "Passport / foreign ID", other: "No ID / other" };
const NATURE = { A: "A – Individual with RSA ID", B: "B – Individual with foreign ID / passport", C: "C – Director of private company / CC member", M: "M – Individual with no valid ID / passport" };
const RET = { pension: "Pension fund (4001)", provident: "Provident fund (4003)", ra: "Retirement annuity (4006)" };
const BANK_TYPES = { Cheque: "Cheque / current", Savings: "Savings", Transmission: "Transmission", Other: "Other" };

// Editor for payslip lines / standing monthly items
export function ItemsEditor({ items, onChange, disabled }) {
  const [kind, setKind] = useState("earning");
  const set = (id, p) => onChange(items.map(i => (i.id === id ? { ...i, ...p } : i)));
  const add = () => { const c = ITEM_CATALOG[kind][0]; onChange([...items, { id: uid(), kind, code: c.code, label: c.label, amount: "", pct: c.pct ?? "" }]); };
  const pick = (id, k, code) => { const c = ITEM_CATALOG[k].find(x => x.code === code); set(id, { code, label: c.label, pct: c.pct ?? "" }); };
  return (
    <div>
      {items.map(i => (
        <div key={i.id} style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 6 }}>
          <span style={{ fontSize: 11, color: COLORS.textMute, width: 130 }}>{KIND_LABEL[i.kind]}</span>
          <select data-testid="item-code" disabled={disabled} style={{ ...inputStyle, width: 290, padding: "5px 6px" }} value={i.code} onChange={e => pick(i.id, i.kind, e.target.value)}>
            {ITEM_CATALOG[i.kind].map(c => <option key={c.code} value={c.code}>{/^\d/.test(c.code) ? c.code + " – " : ""}{c.label}</option>)}
          </select>
          <input data-testid="item-label" disabled={disabled} style={{ ...inputStyle, width: 150, padding: "5px 6px" }} value={i.label} onChange={e => set(i.id, { label: e.target.value })} title="Description shown on the payslip" />
          <input data-testid="item-amount" disabled={disabled} placeholder="Amount" style={{ ...inputStyle, width: 90, padding: "5px 6px", textAlign: "right" }} value={i.amount} onChange={e => set(i.id, { amount: e.target.value })} />
          {i.kind === "earning" && <><input disabled={disabled} style={{ ...inputStyle, width: 60, padding: "5px 6px", textAlign: "right" }} value={i.pct} onChange={e => set(i.id, { pct: e.target.value })} title="% of the amount that is taxable (travel allowance: 80)" /><span style={{ fontSize: 11, color: COLORS.textMute }}>% taxable</span></>}
          {!disabled && <button type="button" onClick={() => onChange(items.filter(x => x.id !== i.id))} style={{ border: 0, background: "none", color: COLORS.rust, cursor: "pointer" }}>✕</button>}
        </div>))}
      {!disabled && <div style={{ display: "flex", gap: 6 }}>
        <select style={{ ...inputStyle, width: 220, padding: "5px 6px" }} value={kind} onChange={e => setKind(e.target.value)}>{Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <Button type="button" variant="secondary" onClick={add}>+ Add line</Button></div>}
    </div>
  );
}

const blank = () => ({ full_name: "", surname: "", first_names: "", initials: "", id_type: "rsa", id_number: "", passport_country: "", birth_date: "", gender: "", nature_of_person: "A",
  code: "", job_title: "", department: "", start_date: todayISO(), end_date: "", termination_reason: "", status: "Active", category: "Permanent Employee",
  hours_per_week: 40, days_per_week: 5, leave_days_per_year: 15, leave_opening: 0,
  pay_type: "monthly", rate: "", paye_mode: "none", paye_fixed: "", age_group: "under65", uif_applies: true, tax_number: "", tax_directive: "",
  retirement_type: "pension", retirement_ee: "", retirement_er: "", medical_members: 0, medical_ee: "", medical_er: "",
  res_unit: "", res_street: "", res_suburb: "", res_city: "", res_postal_code: "", res_country: "South Africa",
  bank_name: "", bank_branch: "", bank_account: "", bank_account_type: "Cheque", pay_method: "EFT", phone: "", email: "", bank_details: "", notes: "", recurring: [] });

export function Employees({ employees, canEdit, reload, setMsg }) {
  const [e, setE] = useState(null);
  const [q, setQ] = useState("");
  async function save() {
    const first = (e.first_names || "").trim(), sur = (e.surname || "").trim();
    const full = (e.full_name || "").trim() || [first, sur].filter(Boolean).join(" ");
    if (!full) { setMsg("Enter the employee's name."); return; }
    const row = {
      full_name: full, surname: sur, first_names: first, initials: (e.initials || first.split(/\s+/).filter(Boolean).map(w => w[0].toUpperCase()).join("")), id_type: e.id_type, id_number: e.id_number || "", passport_country: e.passport_country || "",
      birth_date: e.birth_date || null, gender: e.gender || "", nature_of_person: e.nature_of_person || "A",
      code: e.code || "", job_title: e.job_title || "", department: e.department || "", start_date: e.start_date || null, end_date: e.end_date || null, termination_reason: e.termination_reason || "", status: e.status, category: e.category || "Permanent Employee",
      hours_per_week: n(e.hours_per_week), days_per_week: n(e.days_per_week), leave_days_per_year: n(e.leave_days_per_year), leave_opening: n(e.leave_opening),
      pay_type: e.pay_type, rate: n(e.rate), paye_mode: e.paye_mode, paye_fixed: n(e.paye_fixed), age_group: e.age_group, uif_applies: !!e.uif_applies, tax_number: e.tax_number || "", tax_directive: e.tax_directive || "",
      retirement_type: e.retirement_type || "pension", retirement_ee: n(e.retirement_ee), retirement_er: n(e.retirement_er), medical_members: Math.round(n(e.medical_members)), medical_ee: n(e.medical_ee), medical_er: n(e.medical_er),
      res_unit: e.res_unit || "", res_street: e.res_street || "", res_suburb: e.res_suburb || "", res_city: e.res_city || "", res_postal_code: e.res_postal_code || "", res_country: e.res_country || "South Africa",
      bank_name: e.bank_name || "", bank_branch: e.bank_branch || "", bank_account: e.bank_account || "", bank_account_type: e.bank_account_type || "Cheque", pay_method: e.pay_method || "EFT",
      phone: e.phone || "", email: e.email || "", bank_details: e.bank_details || "", notes: e.notes || "", recurring: (e.recurring || []).filter(i => n(i.amount) !== 0),
    };
    const { error } = e.id ? await supabase.from("employees").update(row).eq("id", e.id) : await supabase.from("employees").insert(row);
    if (error) { setMsg("Save failed: " + error.message + " — has the Phase 9 SQL been run?"); return; }
    setE(null); setMsg("Employee saved."); reload();
  }
  async function remove(x) {
    if (!window.confirm(`Delete ${x.full_name}? Their payslips and leave records are deleted too. (Setting them to Inactive is usually better.)`)) return;
    const { error } = await supabase.from("employees").delete().eq("id", x.id);
    if (error) setMsg("Delete failed: " + error.message); else reload();
  }
  const F = stable("hrEmployees.jsx:F:77", ({ label, f, type, w = 180, ph }) => <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label><input type={type || "text"} placeholder={ph} style={inputStyle} value={e[f] ?? ""} onChange={ev => setE({ ...e, [f]: ev.target.value })} /></div>);
  const S = stable("hrEmployees.jsx:S:78", ({ label, f, opts, w = 180 }) => <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label><select style={inputStyle} value={e[f] ?? ""} onChange={ev => setE({ ...e, [f]: ev.target.value })}>{Object.entries(opts).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>);
  const H = stable("hrEmployees.jsx:H:79", ({ children }) => <div style={{ width: "100%", fontWeight: 700, marginTop: 10, paddingBottom: 4, borderBottom: `1px solid ${COLORS.line}`, color: COLORS.textMain }}>{children}</div>);
  const active = employees.filter(x => x.status === "Active");
  const shown = employees.filter(x => `${x.full_name} ${x.code} ${x.job_title} ${x.id_number}`.toLowerCase().includes(q.trim().toLowerCase()));
  const missing = x => [!x.id_number && "ID", !x.tax_number && "tax no.", !x.birth_date && "birth date", !x.bank_account && "bank"].filter(Boolean);
  return (
    <>
      <Card>
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
          <StatBlock label="Active employees" value={String(active.length)} />
          <StatBlock label="Monthly salary bill (monthly-paid)" value={fmtMoney(active.filter(x => x.pay_type === "monthly").reduce((s, x) => s + n(x.rate), 0))} />
        </div>
      </Card>
      {e && (
        <Card>
          <SectionTitle>{e.id ? "Edit employee" : "New employee"}</SectionTitle>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <H>Personal details (needed for IRP5 / UIF)</H>
            <F label="Surname" f="surname" /><F label="First names" f="first_names" w={220} /><F label="Initials" f="initials" w={90} /><F label="Full name (shown on documents)" f="full_name" w={240} ph="auto from first names + surname" />
            <S label="ID type" f="id_type" opts={ID_TYPES} /><F label={e.id_type === "rsa" ? "ID number" : "Passport / ID number"} f="id_number" />{e.id_type === "passport" && <F label="Country of passport" f="passport_country" />}
            <F label="Date of birth" f="birth_date" type="date" w={150} /><S label="Gender" f="gender" opts={{ "": "—", Male: "Male", Female: "Female" }} w={120} /><S label="SARS nature of person" f="nature_of_person" opts={NATURE} w={300} />
            <F label="Phone" f="phone" /><F label="E-mail" f="email" />
            <H>Employment</H>
            <F label="Employee no." f="code" w={110} /><F label="Job title" f="job_title" /><F label="Department" f="department" /><S label="Employee category" f="category" opts={CATEGORIES} w={250} />
            <F label="Date engaged" f="start_date" type="date" w={150} /><F label="Date terminated" f="end_date" type="date" w={150} /><F label="Reason for termination" f="termination_reason" w={220} /><S label="Status" f="status" opts={{ Active: "Active", Inactive: "Inactive" }} w={130} />
            <F label="Working hours per week" f="hours_per_week" w={150} /><F label="Working days per week" f="days_per_week" w={150} /><F label="Annual leave days per year" f="leave_days_per_year" w={170} /><F label="Leave balance brought forward" f="leave_opening" w={170} />
            <H>Pay and tax</H>
            <S label="Paid by" f="pay_type" opts={PAY_TYPES} /><F label={e.pay_type === "monthly" ? "Monthly salary (R)" : e.pay_type === "daily" ? "Daily rate (R)" : "Hourly rate (R)"} f="rate" w={150} />
            <S label="PAYE tax" f="paye_mode" opts={PAYE_MODES} w={260} />
            {e.paye_mode === "manual" && <F label="Fixed PAYE per month (R)" f="paye_fixed" w={150} />}
            {e.paye_mode === "auto" && <S label="Age group (rebate)" f="age_group" opts={AGE_GROUPS} w={150} />}
            <F label="Income tax reference no." f="tax_number" /><F label="Tax directive no. (if any)" f="tax_directive" />
            <div style={{ flex: "1 1 140px", alignSelf: "flex-end" }}><label style={{ fontSize: 13, display: "flex", gap: 6 }}><input type="checkbox" checked={!!e.uif_applies} onChange={ev => setE({ ...e, uif_applies: ev.target.checked })} />UIF applies</label></div>
            <H>Retirement fund and medical scheme (monthly)</H>
            <S label="Retirement fund type" f="retirement_type" opts={RET} /><F label="Employee contribution (R)" f="retirement_ee" w={160} /><F label="Employer contribution (R)" f="retirement_er" w={160} />
            <F label="Members covered by medical scheme (0 = none)" f="medical_members" w={190} /><F label="Employee medical contribution (R)" f="medical_ee" w={180} /><F label="Employer medical contribution (R)" f="medical_er" w={180} />
            <H>Residential address</H>
            <F label="Unit / complex" f="res_unit" /><F label="Street no. and name" f="res_street" w={240} /><F label="Suburb" f="res_suburb" /><F label="City / town" f="res_city" /><F label="Postal code" f="res_postal_code" w={110} /><F label="Country" f="res_country" />
            <H>Banking details</H>
            <F label="Bank" f="bank_name" /><F label="Branch code" f="bank_branch" w={130} /><F label="Account number" f="bank_account" /><S label="Account type" f="bank_account_type" opts={BANK_TYPES} w={170} /><S label="Pay method" f="pay_method" opts={{ EFT: "EFT", Cash: "Cash", Cheque: "Cheque" }} w={130} />
            <H>Standing monthly items (added to every new payroll, e.g. travel allowance, loan repayment)</H>
            <div style={{ width: "100%" }}><ItemsEditor items={e.recurring || []} onChange={v => setE({ ...e, recurring: v })} /></div>
            <F label="Notes" f="notes" w={400} />
          </div>
          <div style={{ height: 12 }} /><div style={{ display: "flex", gap: 8 }}><Button onClick={save}>Save employee</Button><Button variant="secondary" onClick={() => setE(null)}>Cancel</Button></div>
        </Card>
      )}
      <Card>
        <SectionTitle right={canEdit && <Button onClick={() => setE(blank())}>+ New employee</Button>}>Employees</SectionTitle>
        <div style={{ margin: "0 0 12px" }}><input type="search" placeholder="Find an employee…" value={q} onChange={ev => setQ(ev.target.value)} style={{ ...inputStyle, width: 260 }} /></div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><Th>Name</Th><Th>Job title</Th><Th>Category</Th><Th>Paid</Th><Th right>Rate</Th><Th>PAYE</Th><Th>Status</Th><Th></Th></tr></thead>
            <tbody>
              {shown.map(x => (
                <tr key={x.id}><Td><b>{x.full_name}</b><br /><small style={{ color: COLORS.textMute }}>{x.code} {x.department}</small>{missing(x).length > 0 && <div><small style={{ color: COLORS.rust }}>Missing for SARS: {missing(x).join(", ")}</small></div>}</Td><Td>{x.job_title}</Td><Td><small>{x.category || "Permanent Employee"}</small></Td><Td>{PAY_TYPES[x.pay_type]}</Td><Td right>{fmtMoney(x.rate)}</Td><Td><small>{x.paye_mode === "auto" ? "Auto" : x.paye_mode === "manual" ? fmtMoney(x.paye_fixed) : "None"}</small></Td>
                  <Td><Badge color={x.status === "Active" ? COLORS.green : COLORS.textMute}>{x.status}</Badge></Td>
                  <Td style={{ whiteSpace: "nowrap" }}>{canEdit && <><Button variant="secondary" style={{ padding: "3px 12px", marginRight: 6 }} onClick={() => setE({ ...blank(), ...Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v ?? blank()[k] ?? ""])), recurring: Array.isArray(x.recurring) ? x.recurring : [] })}>Edit</Button><Button variant="danger" style={{ padding: "3px 12px" }} onClick={() => remove(x)}>✕</Button></>}</Td></tr>
              ))}
              {!employees.length && <tr><Td><span style={{ color: COLORS.textMute }}>No employees yet.</span></Td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

const EMP_FIELDS = [["company_name", "Registered company name"], ["trading_name", "Trading name"], ["registration_no", "Company registration no. (CIPC)"], ["paye_ref", "PAYE reference no. (7…)"], ["sdl_ref", "SDL reference no. (L…)"], ["uif_ref", "UIF reference no. (U…)"], ["coida_ref", "COIDA / Rand Mutual employer no."], ["sic_code", "SIC code"], ["trade_class", "Trade classification"],
  ["addr_unit", "Unit / building"], ["addr_street", "Street no. and name"], ["addr_suburb", "Suburb"], ["addr_city", "City"], ["addr_postal_code", "Postal code"], ["province", "Province"], ["phone", "Telephone"], ["email", "E-mail"],
  ["contact_person", "SARS / payroll contact person"], ["contact_position", "Contact position"], ["contact_phone", "Contact phone"], ["contact_email", "Contact e-mail"], ["director_name", "Director / signatory name"], ["director_id", "Director ID number"], ["director_email", "Director e-mail"],
  ["bank_name", "Bank"], ["bank_branch", "Branch code"], ["bank_account", "Account number"]];
export function EmployerDetails({ employer, canEdit, reload, setMsg }) {
  const [x, setX] = useState({ ...employer });
  async function save() {
    const row = Object.fromEntries(EMP_FIELDS.map(([k]) => [k, x[k] || ""]));
    const { error } = await supabase.from("employer_details").upsert({ id: 1, ...row });
    if (error) setMsg("Save failed: " + error.message + " — has the Phase 9 SQL been run?"); else { setMsg("Employer details saved."); reload(); }
  }
  return (
    <Card>
      <SectionTitle sub="These details appear on EMP201, EMP501, IRP5 / IT3(a), UIF, COIDA and HR documents. Your logo, address and footer on payslips still come from the Branding tab.">Employer details (SARS, UIF, COIDA)</SectionTitle>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        {EMP_FIELDS.map(([k, l]) => <div key={k} style={{ flex: "1 1 230px" }}><Label>{l}</Label><input disabled={!canEdit} style={inputStyle} value={x[k] ?? ""} onChange={e => setX({ ...x, [k]: e.target.value })} /></div>)}
      </div>
      {canEdit && <><div style={{ height: 12 }} /><Button onClick={save}>Save employer details</Button></>}
    </Card>
  );
}
