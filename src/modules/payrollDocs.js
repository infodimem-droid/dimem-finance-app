// Builds payroll, HR and SARS documents from employee + payroll data. Each builder returns a plain
// "document model" (JSON) that the Reports screen can show, edit, save, print, e-mail and export.
import { slipCodes, sumCodes, taxYearOf, taxYearPeriods, taxYearLabel, round2, CODE_NAMES } from "./payrollCalc.js";

const n = v => { const x = parseFloat(String(v ?? "").replace(/\s/g, "").replace(",", ".")); return isFinite(x) ? x : 0; };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const periodLabel = p => { const [y, m] = String(p).split("-"); return `${MONTHS[(Number(m) || 1) - 1]} ${y}`; };
const fmtDate = d => { if (!d) return ""; const x = new Date(d); return isNaN(x) ? String(d) : `${x.getDate()} ${MONTHS[x.getMonth()]} ${x.getFullYear()}`; };
const lastDay = ty => new Date(ty, 2, 0).getDate();
const today = () => new Date().toISOString().slice(0, 10);

export const DOC_TYPES = {
  payroll: { label: "Payroll reports", docs: [
    ["register", "Payroll register", "month"], ["salary", "Salary summary & EFT list", "month"], ["cost", "Employee cost report", "month-or-year"],
    ["overtime", "Overtime report", "year"], ["annual", "Annual payroll summary", "year"], ["deductions", "Deductions report", "month-or-year"], ["loans", "Loan & advance balances", "none"], ["leave", "Leave report", "calyear"], ["master", "Employee master list", "none"] ] },
  sars: { label: "SARS & statutory", docs: [
    ["emp201", "EMP201 monthly declaration", "month"], ["emp501", "EMP501 reconciliation", "year+half"], ["irp5", "IRP5 / IT3(a) tax certificate", "year+emp"],
    ["irp5all", "All tax certificates for a tax year", "year"], ["uif", "UIF declaration report (UI-19)", "month"], ["sdl", "SDL report", "month"], ["paye", "PAYE report", "month"],
    ["coida", "COIDA earnings declaration (Rand Mutual Assurance)", "none"] ] },
  hr: { label: "HR documents", docs: [
    ["contract", "Employment contract / written particulars (BCEA s29)", "emp"], ["service", "Certificate of service (BCEA s42)", "emp"] ] },
};
export const DOC_LABEL = Object.fromEntries(Object.values(DOC_TYPES).flatMap(g => g.docs.map(d => [d[0], d[1]])));

const kv = (title, rows, cols = 2) => ({ kind: "kv", title, cols, rows: rows.map(([k, v, key]) => ({ k, v: v ?? "", key: key || k, edit: true })) });
const table = (title, columns, rows, total, note) => ({ kind: "table", title, columns, rows, total, note });
const text = (title, t) => ({ kind: "text", title, text: t });
const sign = (...labels) => ({ kind: "sign", labels });
const M = (key, label) => ({ key, label, money: true, align: "right" });
const T = (key, label) => ({ key, label });

const fullName = e => e ? ([e.first_names, e.surname].filter(Boolean).join(" ") || e.full_name) : "";
const empAddr = e => [e.res_unit, e.res_street, e.res_suburb, e.res_city, e.res_postal_code].filter(Boolean).join(", ");
const idText = e => (e.id_type === "passport" ? `Passport ${e.id_number || ""}${e.passport_country ? " (" + e.passport_country + ")" : ""}` : e.id_number || "");
const employerName = ctx => ctx.employer?.company_name || ctx.branding?.name || "";
const employerAddr = ctx => { const x = ctx.employer || {}; const a = [x.addr_unit, x.addr_street, x.addr_suburb, x.addr_city, x.addr_postal_code].filter(Boolean).join(", "); return a || ctx.branding?.address || ""; };

function employerBlock(ctx, extra = []) {
  const x = ctx.employer || {};
  return kv("Employer", [["Employer name", employerName(ctx)], ["PAYE reference no.", x.paye_ref || ""], ["SDL reference no.", x.sdl_ref || ""], ["UIF reference no.", x.uif_ref || ""], ["COIDA / RMA no.", x.coida_ref || ""], ["Address", employerAddr(ctx)], ...extra]);
}
const slipsFor = (ctx, periods) => ctx.slips.filter(s => periods.includes(s.period));
const empOf = (ctx, s) => ctx.employees.find(e => e.id === s.employee_id) || {};
const codeOf = (ctx, s) => slipCodes(s, empOf(ctx, s));
const otherEarn = s => round2(n(s.gross) - n(s.basic) - n(s.overtime) - n(s.bonus));
const otherDed = s => round2(n(s.ret_ee) + n(s.med_ee) + n(s.item_ded) + n(s.other_deductions));
const draftNote = (ctx, periods) => (ctx.runs || []).some(r => periods.includes(r.period) && r.status !== "final") ? "Some of these months are still DRAFT payrolls – finalise them before submitting anything to SARS." : "";
const base = (type, title, subtitle, sections, extra = {}) => ({ type, title, subtitle, sections, generated: today(), ...extra });

function byEmployee(ctx, slips) {
  const map = new Map();
  slips.forEach(s => { const k = s.employee_id || s.employee_name; if (!map.has(k)) map.set(k, []); map.get(k).push(s); });
  return [...map.entries()].map(([k, list]) => ({ key: k, emp: empOf(ctx, list[0]), name: list[0].employee_name, list }));
}
const sumOf = (list, f) => round2(list.reduce((s, x) => s + n(typeof f === "function" ? f(x) : x[f]), 0));

// ---------- payroll reports ----------
export function payrollRegister(ctx, { period }) {
  const slips = slipsFor(ctx, [period]);
  const rows = slips.map(s => { const e = empOf(ctx, s); return { code: e.code || "", name: s.employee_name, basic: s.basic, overtime: s.overtime, bonus: s.bonus, other: otherEarn(s), gross: s.gross, paye: s.paye, uif: s.uif_emp, ded: otherDed(s), net: s.net, uif_er: s.uif_er, sdl: s.sdl }; });
  return base("register", "Payroll register", periodLabel(period), [
    employerBlock(ctx),
    table(null, [T("code", "Emp no."), T("name", "Employee"), M("basic", "Basic"), M("overtime", "Overtime"), M("bonus", "Bonus"), M("other", "Other earnings"), M("gross", "Gross"), M("paye", "PAYE"), M("uif", "UIF (emp)"), M("ded", "Other deductions"), M("net", "Net pay"), M("uif_er", "UIF (employer)"), M("sdl", "SDL")], rows,
      { label: "TOTAL", sum: ["basic", "overtime", "bonus", "other", "gross", "paye", "uif", "ded", "net", "uif_er", "sdl"] }, draftNote(ctx, [period]))], { wide: true });
}
export function salarySummary(ctx, { period }) {
  const slips = slipsFor(ctx, [period]);
  const cats = {}; slips.forEach(s => { const c = empOf(ctx, s).category || "Other"; cats[c] = cats[c] || { category: c, count: 0, gross: 0, paye: 0, uif: 0, ded: 0, net: 0 }; const r = cats[c]; r.count++; r.gross += n(s.gross); r.paye += n(s.paye); r.uif += n(s.uif_emp); r.ded += otherDed(s); r.net += n(s.net); });
  const eft = slips.map(s => { const e = empOf(ctx, s); return { name: s.employee_name, bank: e.bank_name || "", branch: e.bank_branch || "", account: e.bank_account || "", type: e.bank_account_type || "", method: e.pay_method || "EFT", net: s.net }; });
  return base("salary", "Salary summary & EFT payment list", periodLabel(period), [
    employerBlock(ctx),
    table("Summary by employee category", [T("category", "Category"), { key: "count", label: "Employees", align: "right" }, M("gross", "Gross"), M("paye", "PAYE"), M("uif", "UIF"), M("ded", "Other deductions"), M("net", "Net pay")], Object.values(cats).map(r => ({ ...r, gross: round2(r.gross), paye: round2(r.paye), uif: round2(r.uif), ded: round2(r.ded), net: round2(r.net) })), { label: "TOTAL", sum: ["count", "gross", "paye", "uif", "ded", "net"] }),
    table("EFT payment list (net pay to each employee)", [T("name", "Employee"), T("bank", "Bank"), T("branch", "Branch code"), T("account", "Account no."), T("type", "Account type"), T("method", "Pay method"), M("net", "Net pay")], eft, { label: "TOTAL TO PAY", sum: ["net"] }, draftNote(ctx, [period]))]);
}
export function employeeCost(ctx, { period, taxYear }) {
  const periods = period ? [period] : taxYearPeriods(taxYear);
  const slips = slipsFor(ctx, periods);
  const rows = byEmployee(ctx, slips).map(g => { const L = g.list; return { code: g.emp.code || "", name: g.name, dept: g.emp.department || g.emp.category || "", gross: sumOf(L, "gross"), uif_er: sumOf(L, "uif_er"), sdl: sumOf(L, "sdl"), ret_er: sumOf(L, "ret_er"), med_er: sumOf(L, "med_er"), total: round2(sumOf(L, "gross") + sumOf(L, "uif_er") + sumOf(L, "sdl") + sumOf(L, "ret_er") + sumOf(L, "med_er")) }; });
  return base("cost", "Employee cost report (cost to company)", period ? periodLabel(period) : `Tax year ${taxYear}: ${taxYearLabel(taxYear)}`, [
    employerBlock(ctx),
    table(null, [T("code", "Emp no."), T("name", "Employee"), T("dept", "Department / category"), M("gross", "Gross pay"), M("uif_er", "Employer UIF"), M("sdl", "SDL"), M("ret_er", "Employer retirement"), M("med_er", "Employer medical"), M("total", "Total cost to company")], rows, { label: "TOTAL", sum: ["gross", "uif_er", "sdl", "ret_er", "med_er", "total"] }, draftNote(ctx, periods))]);
}
export function overtimeReport(ctx, { taxYear }) {
  const periods = taxYearPeriods(taxYear);
  const rows = slipsFor(ctx, periods).filter(s => n(s.overtime) > 0).sort((a, b) => a.period.localeCompare(b.period) || a.employee_name.localeCompare(b.employee_name))
    .map(s => ({ period: periodLabel(s.period), name: s.employee_name, code: empOf(ctx, s).code || "", overtime: s.overtime }));
  return base("overtime", "Overtime report", `Tax year ${taxYear}: ${taxYearLabel(taxYear)}`, [employerBlock(ctx), table(null, [T("period", "Month"), T("code", "Emp no."), T("name", "Employee"), M("overtime", "Overtime paid")], rows, { label: "TOTAL", sum: ["overtime"] }, rows.length ? "" : "No overtime was paid in this tax year.")]);
}
export function annualSummary(ctx, { taxYear }) {
  const periods = taxYearPeriods(taxYear);
  const months = periods.map(p => { const L = slipsFor(ctx, [p]); return { month: periodLabel(p), count: L.length, gross: sumOf(L, "gross"), paye: sumOf(L, "paye"), uif: sumOf(L, "uif_emp"), uif_er: sumOf(L, "uif_er"), sdl: sumOf(L, "sdl"), ded: sumOf(L, otherDed), net: sumOf(L, "net") }; });
  const emps = byEmployee(ctx, slipsFor(ctx, periods)).map(g => ({ code: g.emp.code || "", name: g.name, gross: sumOf(g.list, "gross"), paye: sumOf(g.list, "paye"), uif: sumOf(g.list, "uif_emp"), ded: sumOf(g.list, otherDed), net: sumOf(g.list, "net") }));
  return base("annual", "Annual payroll summary", `Tax year ${taxYear}: ${taxYearLabel(taxYear)}`, [
    employerBlock(ctx),
    table("By month", [T("month", "Month"), { key: "count", label: "Employees", align: "right" }, M("gross", "Gross"), M("paye", "PAYE"), M("uif", "UIF (emp)"), M("uif_er", "UIF (employer)"), M("sdl", "SDL"), M("ded", "Other deductions"), M("net", "Net pay")], months, { label: "TOTAL", sum: ["gross", "paye", "uif", "uif_er", "sdl", "ded", "net"] }, draftNote(ctx, periods)),
    table("By employee", [T("code", "Emp no."), T("name", "Employee"), M("gross", "Gross"), M("paye", "PAYE"), M("uif", "UIF (emp)"), M("ded", "Other deductions"), M("net", "Net pay")], emps, { label: "TOTAL", sum: ["gross", "paye", "uif", "ded", "net"] })], { wide: true });
}
export function leaveBalance(emp, leave, year, asAt = today()) {
  const start = emp.start_date ? new Date(emp.start_date) : new Date(year, 0, 1);
  const from = new Date(Math.max(start.getTime(), new Date(year, 0, 1).getTime()));
  const to = new Date(Math.min(new Date(asAt).getTime(), new Date(year, 11, 31).getTime()));
  const months = Math.max(0, (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth() + 1);
  const accrued = round2((n(emp.leave_days_per_year ?? 15) / 12) * Math.min(12, months));
  const taken = leave.filter(l => l.employee_id === emp.id && l.kind === "Annual" && String(l.start_date).startsWith(String(year))).reduce((s, l) => s + n(l.days), 0);
  const sick = leave.filter(l => l.employee_id === emp.id && l.kind === "Sick" && String(l.start_date).startsWith(String(year))).reduce((s, l) => s + n(l.days), 0);
  const other = leave.filter(l => l.employee_id === emp.id && !["Annual", "Sick"].includes(l.kind) && String(l.start_date).startsWith(String(year))).reduce((s, l) => s + n(l.days), 0);
  const opening = n(emp.leave_opening);
  return { opening, accrued, taken, sick, other, balance: round2(opening + accrued - taken) };
}
export function leaveReport(ctx, { year }) {
  const act = ctx.employees.filter(e => e.status === "Active" || (e.end_date && String(e.end_date).startsWith(String(year))));
  const rows = act.map(e => { const b = leaveBalance(e, ctx.leave, year); return { code: e.code || "", name: e.full_name, per_year: n(e.leave_days_per_year ?? 15), opening: b.opening, accrued: b.accrued, taken: b.taken, sick: b.sick, other: b.other, balance: b.balance }; });
  const num = (key, label) => ({ key, label, align: "right" });
  const det = ctx.leave.filter(l => String(l.start_date).startsWith(String(year))).sort((a, b) => String(a.start_date).localeCompare(String(b.start_date))).map(l => ({ name: ctx.employees.find(e => e.id === l.employee_id)?.full_name || "", kind: l.kind, from: l.start_date, to: l.end_date, days: l.days, note: l.note || "" }));
  return base("leave", "Leave report", `Calendar year ${year} (annual leave accrues monthly from each employee's leave days per year; sick leave is shown separately)`, [
    employerBlock(ctx),
    table("Leave balances", [T("code", "Emp no."), T("name", "Employee"), num("per_year", "Days / year"), num("opening", "Opening balance"), num("accrued", "Accrued"), num("taken", "Annual taken"), num("sick", "Sick taken"), num("other", "Other leave"), num("balance", "Annual balance")], rows, null),
    table("Leave taken", [T("name", "Employee"), T("kind", "Type"), T("from", "From"), T("to", "To"), { key: "days", label: "Days", align: "right" }, T("note", "Note")], det, { label: "TOTAL DAYS", sum: ["days"] })]);
}
export function masterList(ctx) {
  const rows = ctx.employees.map(e => ({ code: e.code || "", name: e.full_name, id: idText(e), tax: e.tax_number || "", job: e.job_title || "", cat: e.category || "", start: e.start_date || "", end: e.end_date || "", status: e.status, pay: e.pay_type === "monthly" ? "Monthly" : e.pay_type === "daily" ? "Daily" : "Hourly", rate: e.rate, phone: e.phone || "", bank: [e.bank_name, e.bank_account].filter(Boolean).join(" ") }));
  return base("master", "Employee master list", `As at ${fmtDate(today())}`, [employerBlock(ctx), table(null, [T("code", "Emp no."), T("name", "Name"), T("id", "ID / passport"), T("tax", "Tax no."), T("job", "Job title"), T("cat", "Category"), T("start", "Engaged"), T("end", "Terminated"), T("status", "Status"), T("pay", "Paid"), M("rate", "Rate"), T("phone", "Phone"), T("bank", "Bank / account")], rows, null)], { wide: true });
}

export function deductionReport(ctx, { period, taxYear }) {
  const periods = period ? [period] : taxYearPeriods(taxYear);
  const slips = slipsFor(ctx, periods);
  const sumItems = (L, codes) => round2(L.reduce((s, x) => s + (x.items || []).filter(i => i.kind === "deduction" && (codes ? codes.includes(i.code) : !["loan", "advance", "equipment", "damage", "union"].includes(i.code))).reduce((a, i) => a + n(i.amount), 0), 0));
  const rows = byEmployee(ctx, slips).map(g => { const L = g.list; const r = { code: g.emp.code || "", name: g.name, paye: sumOf(L, "paye"), uif: sumOf(L, "uif_emp"), ret: sumOf(L, "ret_ee"), med: sumOf(L, "med_ee"), loan: sumItems(L, ["loan"]), adv: sumItems(L, ["advance"]), equip: sumItems(L, ["equipment"]), dmg: sumItems(L, ["damage"]), union: sumItems(L, ["union"]), other: round2(sumItems(L) + sumOf(L, "other_deductions")) }; r.total = round2(r.paye + r.uif + r.ret + r.med + r.loan + r.adv + r.equip + r.dmg + r.union + r.other); return r; });
  const keys = ["paye", "uif", "ret", "med", "loan", "adv", "equip", "dmg", "union", "other", "total"];
  return base("deductions", "Deductions report", period ? periodLabel(period) : `Tax year ${taxYear}: ${taxYearLabel(taxYear)}`, [employerBlock(ctx),
    table(null, [T("code", "Emp no."), T("name", "Employee"), M("paye", "PAYE"), M("uif", "UIF"), M("ret", "Pension / provident / RA"), M("med", "Medical aid"), M("loan", "Loan repayments"), M("adv", "Salary advances"), M("equip", "Equipment"), M("dmg", "Damage recovery"), M("union", "Union"), M("other", "Other"), M("total", "Total deductions")], rows, { label: "TOTAL", sum: keys }, draftNote(ctx, periods))], { wide: true });
}
export function loanBalances(ctx) {
  const deds = ctx.deds || [], hist = ctx.hist || [];
  const rows = deds.filter(d => n(d.total_owed) > 0).map(d => { const paid = round2(hist.filter(h => h.deduction_id === d.id).reduce((s, h) => s + n(h.amount), 0)); return { name: ctx.employees.find(e => e.id === d.employee_id)?.full_name || "", kind: d.kind, label: d.label, start: d.start_period, owed: n(d.total_owed), paid, bal: round2(n(d.total_owed) - paid), status: d.status }; });
  return base("loans", "Loans, advances and recoveries – balances", `As at ${fmtDate(today())}`, [employerBlock(ctx), table(null, [T("name", "Employee"), T("kind", "Type"), T("label", "Description"), T("start", "From"), M("owed", "Total owed"), M("paid", "Recovered"), M("bal", "Balance"), T("status", "Status")], rows, { label: "TOTAL", sum: ["owed", "paid", "bal"] })]);
}

// ---------- SARS / statutory ----------
export function uifReport(ctx, { period }) {
  const slips = slipsFor(ctx, [period]);
  const rows = slips.map(s => { const e = empOf(ctx, s); return { code: e.code || "", name: s.employee_name, id: idText(e), start: e.start_date || "", end: e.end_date || "", rem: round2(n(s.gross)), uif_emp: s.uif_emp, uif_er: s.uif_er, total: round2(n(s.uif_emp) + n(s.uif_er)), reason: e.uif_applies === false ? "Exempt" : "" }; });
  return base("uif", "UIF declaration report (UI-19 / uFiling)", periodLabel(period), [
    employerBlock(ctx),
    table("Employees and contributions (1% employee + 1% employer, on earnings up to the UIF ceiling)", [T("code", "Emp no."), T("name", "Employee"), T("id", "ID / passport"), T("start", "Date engaged"), T("end", "Date terminated"), M("rem", "Remuneration"), M("uif_emp", "Employee UIF"), M("uif_er", "Employer UIF"), M("total", "Total UIF"), T("reason", "Non-contribution reason")], rows, { label: "TOTAL", sum: ["rem", "uif_emp", "uif_er", "total"] }, draftNote(ctx, [period]))], { wide: true });
}
export function sdlReport(ctx, { period }) {
  const slips = slipsFor(ctx, [period]);
  const rows = slips.map(s => ({ code: empOf(ctx, s).code || "", name: s.employee_name, rem: round2(n(s.gross) + n(s.fringe) - n(s.ret_er) - n(s.med_er)), sdl: s.sdl }));
  return base("sdl", "Skills Development Levy (SDL) report", periodLabel(period), [employerBlock(ctx), table("SDL is 1% of leviable remuneration. Employers with a total annual payroll below R500 000 are exempt (set SDL % to 0 in Payroll settings).", [T("code", "Emp no."), T("name", "Employee"), M("rem", "Leviable remuneration"), M("sdl", "SDL (1%)")], rows, { label: "TOTAL", sum: ["rem", "sdl"] }, draftNote(ctx, [period]))]);
}
export function payeReport(ctx, { period }) {
  const slips = slipsFor(ctx, [period]);
  const rows = slips.map(s => { const e = empOf(ctx, s); const c = codeOf(ctx, s); return { code: e.code || "", name: s.employee_name, tax: e.tax_number || "", id: idText(e), income: c["3699"] || round2(n(s.gross)), taxable: n(s.taxable) || round2(n(s.gross)), credit: s.med_credit, paye: s.paye }; });
  return base("paye", "PAYE report", periodLabel(period), [employerBlock(ctx), table(null, [T("code", "Emp no."), T("name", "Employee"), T("tax", "Income tax no."), T("id", "ID / passport"), M("income", "Gross taxable income (3699)"), M("taxable", "Taxable income for PAYE"), M("credit", "Medical credit (4116)"), M("paye", "PAYE (4102)")], rows, { label: "TOTAL", sum: ["income", "taxable", "credit", "paye"] }, draftNote(ctx, [period]))], { wide: true });
}
export function emp201Due(period) {
  const [y, m] = period.split("-").map(Number);
  const d = new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 7));
  while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
export function emp201(ctx, { period }) {
  const slips = slipsFor(ctx, [period]);
  const paye = sumOf(slips, "paye"), sdl = sumOf(slips, "sdl"), uif = round2(sumOf(slips, "uif_emp") + sumOf(slips, "uif_er"));
  const x = ctx.employer || {};
  const rows = [
    { line: "PAYE (employees' tax) – code 4102", amount: paye }, { line: "SDL (skills development levy) – code 4142", amount: sdl }, { line: "UIF (employee + employer) – code 4141", amount: uif },
    { line: "Less: Employment Tax Incentive (ETI) claimed – enter as a negative amount if applicable", amount: 0 }, { line: "Penalties and interest – enter if applicable", amount: 0 },
  ];
  return base("emp201", "EMP201 – Monthly employer declaration", periodLabel(period), [
    employerBlock(ctx, [["Tax period (YYYYMM)", period.replace("-", "")], ["Payment due date", emp201Due(period)], ["Payment reference number (PRN)", x.paye_ref ? `${x.paye_ref}` : ""]]),
    kv("Employees", [["Employees paid", String(slips.length)], ["Total gross remuneration", String(sumOf(slips, "gross").toFixed(2))]]),
    table("Declaration", [T("line", "Liability"), M("amount", "Amount")], rows, { label: "TOTAL PAYABLE TO SARS", sum: ["amount"], signed: true }, `${draftNote(ctx, [period])} ETI is not calculated automatically – capture the amount you are entitled to claim. Submit and pay through SARS eFiling before the due date; use the PRN shown on eFiling.`.trim()),
    sign("Prepared by", "Date")]);
}
export function emp501(ctx, { taxYear, half }) {
  const all = taxYearPeriods(taxYear), periods = half === "interim" ? all.slice(0, 6) : all;
  const rows = periods.map(p => { const L = slipsFor(ctx, [p]); const paye = sumOf(L, "paye"), sdl = sumOf(L, "sdl"), uif = round2(sumOf(L, "uif_emp") + sumOf(L, "uif_er")); const total = round2(paye + sdl + uif); return { month: periodLabel(p), paye, sdl, uif, total, paid: total, diff: 0 }; });
  const slips = slipsFor(ctx, periods);
  const emps = byEmployee(ctx, slips);
  const irp5 = emps.filter(g => sumOf(g.list, "paye") > 0).length, it3a = emps.length - irp5;
  const codes = sumCodes(slips.map(s => codeOf(ctx, s)));
  const certRows = [{ item: "Number of IRP5 certificates", value: irp5 }, { item: "Number of IT3(a) certificates", value: it3a }, { item: "Total employment income (3699)", value: codes["3699"] || 0 }, { item: "PAYE on certificates (4102)", value: codes["4102"] || 0 }, { item: "SDL on certificates (4142)", value: codes["4142"] || 0 }, { item: "UIF on certificates (4141)", value: codes["4141"] || 0 }];
  return base("emp501", `EMP501 – Employer reconciliation (${half === "interim" ? "interim: March–August" : "annual: March–February"})`, `Tax year ${taxYear}: ${taxYearLabel(taxYear)}`, [
    employerBlock(ctx),
    table("Monthly liabilities per payroll compared with payments made (EMP201)", [T("month", "Month"), M("paye", "PAYE"), M("sdl", "SDL"), M("uif", "UIF"), { ...M("total", "Liability per payroll") }, M("paid", "Paid to SARS (edit if different)"), { ...M("diff", "Difference"), calc: { sub: ["total", "paid"] } }], rows, { label: "TOTAL", sum: ["paye", "sdl", "uif", "total", "paid", "diff"] }, draftNote(ctx, periods)),
    table("Tax certificates issued for the period", [T("item", "Item"), { key: "value", label: "Value", align: "right" }], certRows, null, "The totals of the PAYE, SDL and UIF on the certificates must agree with the totals of your EMP201 declarations. Any difference must be corrected before submitting the reconciliation on SARS e@syFile / eFiling."),
    text("Declaration", "I declare that the information contained in this reconciliation is true and correct and agrees to the payroll records and the EMP201 declarations submitted."),
    sign("Employer / authorised representative", "Date")]);
}
export function taxCertificate(ctx, { taxYear, employeeId }) {
  const periods = taxYearPeriods(taxYear);
  const e = ctx.employees.find(x => x.id === employeeId) || {};
  const slips = ctx.slips.filter(s => s.employee_id === employeeId && periods.includes(s.period));
  const c = sumCodes(slips.map(s => slipCodes(s, e)));
  const paye = n(c["4102"]);
  const ranges = (cond) => Object.entries(c).filter(([k]) => cond(+k)).sort((a, b) => a[0] - b[0]).map(([k, v]) => ({ code: k, desc: CODE_NAMES[k] || "", amount: v }));
  const x = ctx.employer || {};
  const start = e.start_date && new Date(e.start_date) > new Date(taxYear - 1, 2, 1) ? e.start_date : `${taxYear - 1}-03-01`;
  const endY = `${taxYear}-02-${lastDay(taxYear)}`;
  const end = e.end_date && e.end_date < endY ? e.end_date : endY;
  const type = paye > 0 ? "IRP5" : "IT3(a)";
  const income = ranges(k => (k >= 3600 && k < 3900) || k === 3699 || k === 3696);
  return base("irp5", `${type} – Employee tax certificate`, `Tax year ${taxYear}: ${taxYearLabel(taxYear)}`, [
    kv("Certificate", [["Certificate type", type], ["Certificate number", `${x.paye_ref || "—"}/${taxYear}/${e.code || ""}`], ["Tax year", String(taxYear)], ["Period employed from", start], ["Period employed to", end], ["Pay periods in tax year", String(periods.length)], ["Pay periods worked", String(slips.length)], ["Reason for non-deduction of tax (IT3(a))", paye > 0 ? "" : "Taxable income below the tax threshold / no tax deducted"]]),
    employerBlock(ctx, [["Trade classification / SIC", [x.trade_class, x.sic_code].filter(Boolean).join(" / ")], ["Employer contact", [x.contact_person, x.contact_phone].filter(Boolean).join(", ")]]),
    kv("Employee", [["Surname / name", e.surname || e.full_name || ""], ["First names", e.first_names || ""], ["Initials", e.initials || ""], ["Nature of person", e.nature_of_person || "A"], ["ID number / passport", idText(e)], ["Date of birth", e.birth_date || ""], ["Income tax reference no.", e.tax_number || ""], ["Employee no.", e.code || ""], ["Residential address", empAddr(e)], ["Employee e-mail", e.email || ""]]),
    table("Income, allowances and fringe benefits (SARS source codes)", [T("code", "Code"), T("desc", "Description"), M("amount", "Amount")], income, null),
    table("Deductions and employer contributions", [T("code", "Code"), T("desc", "Description"), M("amount", "Amount")], ranges(k => (k >= 4000 && k < 4100) || (k >= 4470 && k < 4500)), null),
    table("Employees' tax, UIF and SDL", [T("code", "Code"), T("desc", "Description"), M("amount", "Amount")], ranges(k => k >= 4100 && k < 4200), null, `${draftNote(ctx, periods)} Certificates must agree with the EMP501 reconciliation submitted to SARS before they are issued to the employee.`.trim()),
    sign("Employer signature", "Date")], { employeeId, taxYear, certType: type });
}
const COIDA_MAX = { 2021: 484200, 2022: 506473, 2023: 529264, 2024: 568959, 2025: 597328, 2026: 633168, 2027: 633168 };
export function coidaDeclaration(ctx) {
  const x = ctx.employer || {};
  const rows = Object.keys(COIDA_MAX).map(Number).map(ty => {
    const periods = taxYearPeriods(ty), L = slipsFor(ctx, periods);
    const budget = ty === 2027;
    let earn = 0, months = 0, avg = 0;
    if (L.length) {
      earn = round2(byEmployee(ctx, L).reduce((s, g) => s + Math.min(sumOf(g.list, "gross"), COIDA_MAX[ty]), 0));
      months = periods.filter(p => L.some(s => s.period === p)).length;
      avg = Math.round(L.length / Math.max(1, months));
    } else if (budget) {
      earn = round2(ctx.employees.filter(e => e.status === "Active" && e.pay_type === "monthly").reduce((s, e) => s + Math.min(n(e.rate) * 12, COIDA_MAX[ty]), 0)); months = 12; avg = ctx.employees.filter(e => e.status === "Active").length;
    }
    return { period: `1 March ${ty - 1} – ${lastDay(ty)} February ${ty} ${budget ? "Budgeted" : "Actual"} earnings`, max: COIDA_MAX[ty], earn, months, avg };
  });
  return base("coida", "Earnings declaration (COIDA) – Rand Mutual Assurance", `Prepared ${fmtDate(today())}`, [
    kv("Employer", [["Employer name", employerName(ctx)], ["Employer number", x.coida_ref || ""], ["Business address", employerAddr(ctx)], ["Province", x.province || ""], ["Telephone", x.phone || ""], ["Contact person's e-mail", x.contact_email || x.email || ""], ["Director's e-mail", x.director_email || ""]]),
    text("Notes", "The earnings declared must include all salaries and wages, bonuses, overtime and allowances paid to employees, management and directors of the employer. The earnings for each period must not exceed the COID maximum earnings per person per annum. Submit all periods that were not previously submitted. The system fills each period from payroll where payslips exist; edit any figure before printing."),
    table("Declaration by period", [T("period", "Declaration period"), M("max", "COIDA maximum per person"), M("earn", "Earnings (R)"), { key: "months", label: "No. of months", align: "right" }, { key: "avg", label: "Average employees", align: "right" }], rows, null, "Where there are no payslips in the system for a past period, enter the earnings from your previous payroll records."),
    kv("Declaration signed by", [["Name", x.director_name || ""], ["Capacity", "Director"], ["ID number", x.director_id || ""], ["Date", today()]]),
    text("Declaration", "I, the undersigned, declare that I am duly authorised to complete the earnings declaration on behalf of the company and solemnly confirm that the information provided represents accurately the provisions defined in terms of section 63 of the Compensation for Occupational Injuries and Diseases Act, 130 of 1993 (COIDA), and that my submission is in line with the maximum COID earnings limit for each period."),
    sign("Authorised representative signature (or company stamp)", "Date")]);
}

// ---------- HR documents ----------
const hrsText = e => `${n(e.hours_per_week ?? 40)} hours per week (${n(e.days_per_week ?? 5)} days per week)`;
export function employmentContract(ctx, { employeeId }) {
  const e = ctx.employees.find(x => x.id === employeeId) || {};
  const pay = e.pay_type === "monthly" ? `R${n(e.rate).toFixed(2)} per month` : e.pay_type === "daily" ? `R${n(e.rate).toFixed(2)} per day worked` : `R${n(e.rate).toFixed(2)} per hour worked`;
  return base("contract", "Employment contract – written particulars of employment", `Basic Conditions of Employment Act 75 of 1997, section 29`, [
    kv("Employer", [["Employer name", employerName(ctx)], ["Employer address", employerAddr(ctx)], ["Registration number", ctx.employer?.registration_no || ""], ["Trade / business", ctx.employer?.trade_class || ""]]),
    kv("Employee", [["Full name", e.full_name || ""], ["ID / passport", idText(e)], ["Residential address", empAddr(e)], ["Employee no.", e.code || ""], ["Income tax no.", e.tax_number || ""]]),
    kv("Particulars of employment", [["Job title", e.job_title || ""], ["Employment category", e.category || ""], ["Date of commencement", e.start_date || ""], ["Place of work", employerAddr(ctx)], ["Ordinary hours of work", hrsText(e)], ["Remuneration", pay], ["Pay interval and method", `Monthly, by ${e.pay_method || "EFT"} on or before the last working day of the month`], ["Annual leave", `${n(e.leave_days_per_year ?? 15)} working days per year`], ["Notice period", "As per the BCEA: 1 week (first 6 months), 2 weeks (6 months to 1 year), 4 weeks (over 1 year)"]]),
    text("Job description", e.job_title ? `The employee is employed as ${e.job_title} and will perform all duties reasonably associated with this position, as assigned by the employer.` : ""),
    text("Deductions", "The employer will deduct from the employee's remuneration: income tax (PAYE), the employee's contribution to the Unemployment Insurance Fund (1%), and any other deduction required by law or agreed in writing by the employee."),
    text("General terms", "Overtime is only worked by agreement and is paid at 1.5 times the employee's hourly rate (or as agreed). Sick leave, family responsibility leave and maternity leave are granted in terms of the Basic Conditions of Employment Act. The employee must keep the employer's confidential information confidential. Any change to these particulars must be agreed in writing. A copy of this document must be kept by the employee."),
    sign("Employer signature", "Date", "Employee signature", "Date")]);
}
export function certificateOfService(ctx, { employeeId }) {
  const e = ctx.employees.find(x => x.id === employeeId) || {};
  return base("service", "Certificate of service", "Basic Conditions of Employment Act 75 of 1997, section 42", [
    kv("Certificate", [["Employee's full name", e.full_name || ""], ["ID / passport", idText(e)], ["Employer's name and address", `${employerName(ctx)}, ${employerAddr(ctx)}`], ["Date of employment", e.start_date || ""], ["Date of termination", e.end_date || ""], ["Title of job at termination", e.job_title || ""], ["Remuneration at date of termination", e.pay_type === "monthly" ? `R${n(e.rate).toFixed(2)} per month` : `R${n(e.rate).toFixed(2)} per ${e.pay_type === "daily" ? "day" : "hour"}`], ["Reason for termination (optional)", e.termination_reason || ""]]),
    text("Job description", e.job_title ? `Duties performed: ${e.job_title}.` : ""),
    sign("Employer signature", "Date")]);
}

export const BUILDERS = { register: payrollRegister, salary: salarySummary, cost: employeeCost, overtime: overtimeReport, annual: annualSummary, leave: leaveReport, master: masterList, deductions: deductionReport, loans: loanBalances, emp201, emp501, irp5: taxCertificate, uif: uifReport, sdl: sdlReport, paye: payeReport, coida: coidaDeclaration, contract: employmentContract, service: certificateOfService };

// recompute totals and calculated columns after the user edits a table
export function recalcModel(m) {
  m.sections.forEach(s => {
    if (s.kind !== "table") return;
    s.rows.forEach(r => s.columns.forEach(c => {
      if (c.calc?.sub) r[c.key] = round2(n(r[c.calc.sub[0]]) - n(r[c.calc.sub[1]]));
      if (c.calc?.add) r[c.key] = round2(c.calc.add.reduce((a, k) => a + n(r[k]), 0));
    }));
  });
  return m;
}
export const modelTotal = (s, key) => round2(s.rows.reduce((a, r) => a + n(r[key]), 0));
