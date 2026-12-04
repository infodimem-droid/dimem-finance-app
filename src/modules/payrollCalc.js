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
  uif_emp_pct: 1, uif_er_pct: 1, uif_cap: 17712, sdl_pct: 0, paye: DEFAULT_PAYE,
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

export function monthlyPaye(grossMonthly, ageGroup, paye = DEFAULT_PAYE) {
  const rebate = ageGroup === "over75" ? paye.rebates.over75 : ageGroup === "over65" ? paye.rebates.over65 : paye.rebates.under65;
  const annual = annualTax(grossMonthly * 12, paye) - rebate;
  return round2(Math.max(0, annual) / 12);
}

// emp: { pay_type: monthly|hourly|daily, rate, paye_mode: none|manual|auto, paye_fixed, age_group, uif_applies }
// input: { units, overtime, bonus, allowances, other_deductions }
export function calcPayslip(emp, input, settings = DEFAULT_SETTINGS) {
  const units = input.units === "" || input.units == null ? (emp.pay_type === "monthly" ? 1 : 0) : n(input.units);
  const basic = round2(n(emp.rate) * units);
  const gross = round2(basic + n(input.overtime) + n(input.bonus) + n(input.allowances));
  const uifBase = Math.min(gross, n(settings.uif_cap));
  const uif_emp = emp.uif_applies === false ? 0 : round2((uifBase * n(settings.uif_emp_pct)) / 100);
  const uif_er = emp.uif_applies === false ? 0 : round2((uifBase * n(settings.uif_er_pct)) / 100);
  const sdl = round2((gross * n(settings.sdl_pct)) / 100);
  let paye = 0;
  if (emp.paye_mode === "auto") paye = monthlyPaye(gross, emp.age_group, settings.paye || DEFAULT_PAYE);
  else if (emp.paye_mode === "manual") paye = round2(n(emp.paye_fixed));
  const other = round2(n(input.other_deductions));
  const net = round2(gross - paye - uif_emp - other);
  return { units, basic, gross, paye, uif_emp, uif_er, sdl, other_deductions: other, net };
}
