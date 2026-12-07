// Overtime rules (South African practice used by DiMEM):
//   weekday  : normal hours at the normal rate, overtime hours (entered separately) at 1.5 x
//   Saturday : all hours at 1.5 x          Sunday : all hours at 2 x          public holiday : all hours at 2 x
const n = v => { const x = parseFloat(String(v ?? "").replace(/\s/g, "").replace(",", ".")); return isFinite(x) ? x : 0; };
const r2 = v => Math.round((v + Number.EPSILON) * 100) / 100;

export const dayKind = (dateISO, holidays) => {
  if (holidays && holidays.has(String(dateISO).slice(0, 10))) return "holiday";
  const d = new Date(`${String(dateISO).slice(0, 10)}T12:00:00`).getDay();
  return d === 0 ? "sunday" : d === 6 ? "saturday" : "weekday";
};
export const KIND_MULT = { weekday: 1, saturday: 1.5, sunday: 2, holiday: 2 };
export const KIND_TAG = { weekday: "", saturday: "Saturday 1.5×", sunday: "Sunday 2×", holiday: "Public holiday 2×" };

export const hoursPerDay = emp => { const h = n(emp.hours_per_week) || 40, d = n(emp.days_per_week) || 5; return h / d; };
// Normal hourly rate used for overtime
export function hourlyRate(emp) {
  const rate = n(emp.rate);
  if (emp.pay_type === "hourly") return rate;
  if (emp.pay_type === "daily") return rate / hoursPerDay(emp);
  return (rate * 12) / (52 * (n(emp.hours_per_week) || 40));
}

// rows: timesheet rows of one employee for one month  { work_date, qty, ot_qty }
export function splitTimesheet(emp, rows, holidays) {
  const hr = hourlyRate(emp), hpd = hoursPerDay(emp);
  const out = { normalUnits: 0, h15: 0, h2: 0, rate: r2(hr), lines: [], amount: 0, hours: 0 };
  rows.forEach(x => {
    const kind = dayKind(x.work_date, holidays), q = n(x.qty), ot = n(x.ot_qty);
    if (kind === "weekday") { out.normalUnits += q; out.h15 += ot; }
    else {
      const hrs = (emp.pay_type === "daily" ? q * hpd : q) + ot;
      if (KIND_MULT[kind] === 1.5) out.h15 += hrs; else out.h2 += hrs;
    }
  });
  const mk = (label, hours, mult) => hours > 0 ? { label, hours: r2(hours), mult, rate: r2(hr * mult), amount: r2(hours * hr * mult) } : null;
  out.lines = [mk("Overtime 1.5× (weekday overtime, Saturday)", out.h15, 1.5), mk("Overtime 2× (Sunday, public holiday)", out.h2, 2)].filter(Boolean);
  out.amount = r2(out.lines.reduce((s, l) => s + l.amount, 0));
  out.hours = r2(out.h15 + out.h2);
  out.normalUnits = r2(out.normalUnits);
  return out;
}
// ---- payroll period: "2026-12" with start day 26 = 26 Nov 2026 to 25 Dec 2026. Start day 1 = the calendar month.
const pad = v => String(v).padStart(2, "0");
export const cleanStartDay = v => { const x = Math.round(Number(v)); return x >= 2 && x <= 28 ? x : 1; };
export function periodRange(period, startDay) {
  const [y, m] = String(period).split("-").map(Number), sd = cleanStartDay(startDay);
  if (sd === 1) return { from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(new Date(y, m, 0).getDate())}` };
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
  return { from: `${py}-${pad(pm)}-${pad(sd)}`, to: `${y}-${pad(m)}-${pad(sd - 1)}` };
}
export function periodDates(period, startDay) {
  const { from, to } = periodRange(period, startDay), out = [];
  const d = new Date(`${from}T12:00:00Z`), end = new Date(`${to}T12:00:00Z`);
  while (d <= end) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
}
export const periodText = (period, startDay) => { const r = periodRange(period, startDay); return `${r.from} to ${r.to}`; };
export const inPeriod = (date, period, startDay) => { const r = periodRange(period, startDay), d = String(date).slice(0, 10); return d >= r.from && d <= r.to; };
export const monthRows = (sheets, empId, period, startDay) => (sheets || []).filter(x => x.employee_id === empId && inPeriod(x.work_date, period, startDay));
