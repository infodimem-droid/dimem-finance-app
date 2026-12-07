// Pure South African payroll maths. Defaults are the SARS 2026/27 tax year (1 Mar 2026 - 28 Feb 2027)
// and the UIF rules; all of them are editable in the app (HR > Payroll settings) because they change every year.
// This is a calculation aid - check the first payroll with your accountant / SARS eFiling.

export const DEFAULT_PAYE = {
  year: "2026/27",
  brackets: [ // [upper limit of bracket, base tax, rate %, lower limit of bracket]
    { from: 0, base: 0, rate: 18 },
    { from: 245100, base: 44118, rate: 26 },
    { from: 383100, base: 79998, rate: 31 },
    { from: 530200, base: 125599, rate: 36 },
    { from: 695800, base: 185215, rate: 39 },
    { from: 887000, base: 259783, rate: 41 },
    { from: 1878600, base: 666339, rate: 45 },
  ],
  rebates: { under65: 17820, over65: 17820 + 9765, over75: 17820 + 9765 + 3249 },
};

export const DEFAULT_SETTINGS = {
  period_start_day: 26, uif_emp_pct: 1, uif_er_pct: 1, uif_cap: 17712, sdl_pct: 0, paye: DEFAULT_PAYE,
  med_credit_main: 376, med_credit_extra: 254, ret_cap_pct: 27.5, ret_cap_amt: 430000,
};

const n = v => {
  if (typeof v === "number") return isFinite(v) ? v : 0;
  const x = parseFloat(String(v ?? "").replace(/\s/g, "").replace(",", "."));
  return isFinite(x) ? x : 0;
};
export const round2 = v => Math.round((v + Number.EPSILON) * 100) / 100;

export function annualTax(annualIncome, paye = DEFAULT_PAYE) {
  const inc = Math.max(0, annualIncome);
  let b = paye.brackets[0];
  for (const br of paye.brackets) if (inc >= br.from) b = br;
  return b.base + ((inc - b.from) * b.rate) / 100;
}

// monthly PAYE on a monthly taxable amount; `credit` = monthly medical scheme fees tax credit (R)
export function monthlyPaye(grossMonthly, ageGroup, paye = DEFAULT_PAYE, credit = 0) {
  const rebate = ageGroup === "over75" ? paye.rebates.over75 : ageGroup === "over65" ? paye.rebates.over65 : paye.rebates.under65;
  const annual = annualTax(grossMonthly * 12, paye) - rebate - n(credit) * 12;
  return round2(Math.max(0, annual) / 12);
}

// ---- SARS source codes used on payslips and tax certificates (check against the SARS "Guide for codes applicable to employees' tax certificates" each year)
export const ITEM_CATALOG = {
  earning: [
    { code: "3601", label: "Income (extra pay)", pct: 100 },
    { code: "3605", label: "Annual payment (bonus / leave pay on resignation)", pct: 100 },
    { code: "3606", label: "Commission", pct: 100 },
    { code: "3607", label: "Overtime", pct: 100 },
    { code: "3701", label: "Travel allowance", pct: 80 },
    { code: "3713", label: "Other allowance (taxable)", pct: 100 },
  ],
  reimb: [
    { code: "3703", label: "Reimbursive travel (non-taxable)" },
    { code: "3714", label: "Other allowance / reimbursement (non-taxable)" },
  ],
  fringe: [
    { code: "3801", label: "General fringe benefit" },
    { code: "3802", label: "Use of motor vehicle" },
    { code: "3813", label: "Medical costs paid on employee's behalf" },
    { code: "3816", label: "Motor vehicle (operating lease)" },
  ],
  deduction: [
    { code: "LOAN", label: "Loan repayment" },
    { code: "ADVANCE", label: "Advance" },
    { code: "UNION", label: "Union fees" },
    { code: "GARN", label: "Garnishee / maintenance order" },
    { code: "4030", label: "Donations (payroll giving)" },
    { code: "OTHER", label: "Other deduction" },
  ],
};
export const KIND_LABEL = { earning: "Taxable earning", reimb: "Non-taxable payment", fringe: "Fringe benefit (not paid in cash)", deduction: "Deduction" };
export const CODE_NAMES = {
  3601: "Income", 3605: "Annual payment", 3606: "Commission", 3607: "Overtime", 3701: "Travel allowance", 3703: "Reimbursive travel allowance (non-taxable)", 3713: "Other allowances (taxable)", 3714: "Other allowances (non-taxable)",
  3801: "General fringe benefits", 3802: "Use of motor vehicle", 3810: "Medical aid contributions paid on employee's behalf (fringe benefit)", 3813: "Medical costs paid on employee's behalf", 3816: "Motor vehicle (operating lease)", 3817: "Employer pension fund contributions (fringe benefit)",
  3696: "Gross non-taxable income", 3699: "Gross employment income (taxable)",
  4001: "Current pension fund contributions", 4003: "Current provident fund contributions", 4005: "Medical scheme contributions", 4006: "Current retirement annuity fund contributions", 4030: "Donations",
  4472: "Employer pension fund contributions", 4473: "Employer provident fund contributions", 4474: "Employer medical scheme contributions",
  4102: "PAYE (employees' tax)", 4116: "Medical scheme fees tax credit", 4141: "UIF contribution (employee + employer)", 4142: "SDL contribution", 4149: "Total tax, SDL and UIF",
};

const retCodeEE = emp => (emp?.retirement_type === "provident" ? "4003" : emp?.retirement_type === "ra" ? "4006" : "4001");
const retCodeER = emp => (emp?.retirement_type === "provident" ? "4473" : "4472");

export function medicalCredit(members, settings = DEFAULT_SETTINGS) {
  const m = Math.max(0, Math.floor(n(members)));
  if (!m) return 0;
  return n(settings.med_credit_main) * Math.min(m, 2) + n(settings.med_credit_extra) * Math.max(0, m - 2);
}

// emp: { pay_type, rate, paye_mode, paye_fixed, age_group, uif_applies, retirement_ee, retirement_er, medical_ee, medical_er, medical_members }
// input: { units, overtime, bonus, allowances, other_deductions, items: [{kind, code, label, amount, pct}] }
export function calcPayslip(emp, input, settings = DEFAULT_SETTINGS) {
  const S = { ...DEFAULT_SETTINGS, ...settings };
  const units = input.units === "" || input.units == null ? (emp.pay_type === "monthly" ? 1 : 0) : n(input.units);
  const items = Array.isArray(input.items) ? input.items : [];
  const sum = (k, f) => items.filter(i => i.kind === k).reduce((s, i) => s + (f ? f(i) : n(i.amount)), 0);
  const basic = round2(n(emp.rate) * units);
  const itemEarn = round2(sum("earning"));
  const itemEarnTaxable = round2(sum("earning", i => (n(i.amount) * (i.pct === "" || i.pct == null ? 100 : n(i.pct))) / 100));
  const nontax = round2(sum("reimb"));
  const itemFringe = round2(sum("fringe"));
  const gross = round2(basic + n(input.overtime) + n(input.bonus) + n(input.allowances) + itemEarn);
  const items2 = items.map(i => (i.kind === "deduction" && i.mode === "percent" ? { ...i, amount: String(round2((gross * n(i.rate)) / 100)) } : i));
  const itemDed = round2(items2.filter(i => i.kind === "deduction").reduce((a, i) => a + n(i.amount), 0));
  const taxableCash = round2(gross - itemEarn + itemEarnTaxable);
  const ret_ee = round2(n(emp.retirement_ee)), ret_er = round2(n(emp.retirement_er));
  const med_ee = round2(n(emp.medical_ee)), med_er = round2(n(emp.medical_er));
  const fringe = round2(itemFringe + med_er + ret_er);
  const uifBase = Math.min(gross, n(S.uif_cap));
  const uif_emp = emp.uif_applies === false ? 0 : round2((uifBase * n(S.uif_emp_pct)) / 100);
  const uif_er = emp.uif_applies === false ? 0 : round2((uifBase * n(S.uif_er_pct)) / 100);
  const sdl = round2(((gross + itemFringe) * n(S.sdl_pct)) / 100);
  const med_credit = round2(Math.min(medicalCredit(emp.medical_members, S), med_ee + med_er));
  const beforeRet = taxableCash + fringe;
  const retDed = Math.min(ret_ee + ret_er, (beforeRet * n(S.ret_cap_pct)) / 100, n(S.ret_cap_amt) / 12);
  const taxable = round2(Math.max(0, beforeRet - retDed));
  let paye = 0;
  if (emp.paye_mode === "auto") paye = monthlyPaye(taxable, emp.age_group, S.paye || DEFAULT_PAYE, med_credit);
  else if (emp.paye_mode === "manual") paye = round2(n(emp.paye_fixed));
  const other = round2(n(input.other_deductions));
  const net = round2(gross + nontax - paye - uif_emp - ret_ee - med_ee - itemDed - other);
  return { units, basic, gross, paye, uif_emp, uif_er, sdl, other_deductions: other, net, taxable, nontax, fringe, ret_ee, ret_er, med_ee, med_er, med_credit, item_ded: itemDed, items: items2 };
}

// ---- tax-year helpers (South African tax year: 1 March – end of February; "2027" = 1 Mar 2026 – 28 Feb 2027)
export const taxYearOf = period => { const [y, m] = String(period).split("-").map(Number); return m >= 3 ? y + 1 : y; };
export const taxYearPeriods = ty => Array.from({ length: 12 }, (_, i) => { const m = ((i + 2) % 12) + 1; const y = m >= 3 ? ty - 1 : ty; return `${y}-${String(m).padStart(2, "0")}`; });
export const taxYearLabel = ty => `1 March ${ty - 1} – ${new Date(ty, 2, 0).getDate()} February ${ty}`;

// Amounts per SARS code for one payslip row (older payslips without the new columns are still understood).
export function slipCodes(s, emp = {}) {
  const c = {};
  const add = (code, amt) => { const a = n(amt); if (a) c[code] = round2((c[code] || 0) + a); };
  add("3601", s.basic); add("3607", s.overtime); add("3605", s.bonus); add("3713", s.allowances);
  (Array.isArray(s.items) ? s.items : []).forEach(i => { if (["earning", "reimb", "fringe"].includes(i.kind) || /^\d{4}$/.test(i.code)) add(i.code, i.amount); });
  add(retCodeEE(emp), s.ret_ee); add("4005", s.med_ee); add("3810", s.med_er); add("4474", s.med_er); add("3817", s.ret_er); add(retCodeER(emp), s.ret_er);
  add("4116", s.med_credit); add("4102", s.paye); add("4141", n(s.uif_emp) + n(s.uif_er)); add("4142", s.sdl);
  let taxableTotal = 0, nonTax = 0;
  Object.entries(c).forEach(([code, v]) => {
    const k = +code;
    if (k >= 3600 && k < 3700 || k >= 3700 && k < 3900) {
      if ([3602, 3703, 3714, 3815].includes(k)) nonTax += v; else taxableTotal += v;
    }
  });
  if (taxableTotal) c["3699"] = round2(taxableTotal);
  if (nonTax) c["3696"] = round2(nonTax);
  const tot = n(c["4102"]) + n(c["4141"]) + n(c["4142"]); if (tot) c["4149"] = round2(tot);
  return c;
}
export const sumCodes = list => list.reduce((acc, c) => { Object.entries(c).forEach(([k, v]) => { acc[k] = round2((acc[k] || 0) + v); }); return acc; }, {});
