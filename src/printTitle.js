// Names a printed document / PDF: it becomes the browser tab title, which is the default file name when saving as PDF.
// Invoices and quotations keep their own existing naming (handled in FinanceLedger.jsx).
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monYear = p => { const [y, m] = String(p || "").split("-"); return m ? `${MON[(Number(m) || 1) - 1]} ${y}` : ""; };
const clean = s => String(s || "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
const join = parts => clean(parts.map(clean).filter(Boolean).join(" - "));
// words month-names in a long label ("November 2026") to three letters
const shortMonths = s => String(s || "").replace(/\b(January|February|March|April|June|July|August|September|October|November|December)\b/g, m => m.slice(0, 3));

export function printTitle(t) {
  if (!t) return "";
  const p = t.payload || {};
  switch (t.type) {
    case "payslip": {
      const who = p.line?.employee_name || p.employee?.full_name || "Employee";
      return clean(`${who} ${monYear(p.periodKey) || shortMonths(p.period)} payslip`);
    }
    case "timesheet": return clean(`${p.employee?.full_name || "Employee"} ${shortMonths(String(p.period || "").replace(/\s*\(.*\)/, ""))} timesheet`);
    case "payrollSummary": return clean(`Payroll summary ${shortMonths(p.period)}`);
    case "payDoc": { const m = (p.models || [])[0] || {}; return join([m.title || "Payroll document", m.subtitle]) || "Payroll document"; }
    case "purchaseOrder": { const po = p.po || {}; return join(["Purchase order", po.number, po.supplier, po.project_name]); }
    case "projectReport": { const pr = p.project || {}; return join(["Project report", pr.code, pr.name, pr.client_name]); }
    case "jobCard": { const j = p.job || {}; return join(["Job card", j.number, j.client_name, p.project || j.title]); }
    case "steelQuote": case "steelBreakdown": {
      const e = p.est || {}; return join([t.type === "steelQuote" ? "Steel quotation" : "Cost breakdown", e.number, e.client, e.name]);
    }
    case "prefabBreakdown": { const e = p.est || {}; return join(["Prefab breakdown", e.number, e.client, e.name]); }
    case "monthlyReport": return join(["Monthly report", `${MON[(Number(p.month) || 1) - 1] || ""} ${p.year || ""}`]);
    case "annualReport": return join(["Annual report", p.year]);
    case "stockList": return `Stock list ${new Date().toISOString().slice(0, 10)}`;
    case "letter": { const l = p.letter || {}; return join(["Letter", l.ref, l.subject, l.recipient?.org || l.recipient?.name]); }
    case "clientStatement": return join(["Statement", p.client]);
    default: return "";
  }
}
