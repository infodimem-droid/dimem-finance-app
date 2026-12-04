// Pure costing logic for the Steel Costing module (ported from the standalone Steel Costing & Quotation Platform).
// No React / no Supabase in here so it can be tested on its own.

const n = v => Number(v) || 0;

export const LABOUR_CATS = ["Fabrication", "Installation", "Welding", "Painting", "Supervision", "Transport", "Other"];
export const LABOUR_UNITS = ["Hour", "Kg", "m²", "m", "Day", "Lump sum"];
export const MANUAL_UNITS = ["Each", "Meter", "Kg", "Ton", "m²", "Set", "Lump sum"];
export const EQUIP_UNITS = ["Day", "Hour", "Week", "Each", "Lump sum"];
export const EST_STATUSES = ["Draft", "Sent", "Approved", "Completed"];

let _id = 0;
export const newId = () => `${Date.now().toString(36)}${(_id++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function makeSection(name, markup) {
  return { id: newId(), name, mats: [], cust: [], lab: [], eq: [], sub: [], markup: markup ?? 15 };
}

// Rows added from the UI
export const NEW_LINE = {
  cust: () => ({ desc: "", unit: "Each", qty: 1, len: 0, kg: 0, uc: 0, galv: false, gr: null }),
  lab: () => ({ desc: "", cat: "Fabrication", qty: 1, unit: "Hour", rate: 0 }),
  eq: () => ({ desc: "", qty: 1, unit: "Day", rate: 0 }),
  sub: () => ({ desc: "", sup: "", cost: 0 }),
};

export function materialToLine(m) {
  const ea = m.unit === "ea";
  return {
    desc: m.name, code: m.code || "", cat: m.category, unit: m.unit,
    len: ea ? n(m.len) : m.unit === "pc" ? 0 : 6, qty: 1, mass: n(m.mass), rate: n(m.price), orig: n(m.price),
    galv: false, gr: null,
  };
}

export function calcSection(est, s) {
  const gr = l => (l.gr === "" || l.gr == null ? n(est.galv) : n(l.gr));
  const m = s.mats.map(l => {
    // unit "pc" = priced per piece (fasteners etc.): cost = qty x price each; "ea" = sold by weight, mass per piece; "m" = per metre
    const meters = l.unit === "pc" ? 0 : n(l.len) * n(l.qty);
    const kg = l.unit === "pc" || l.unit === "ea" ? n(l.qty) * n(l.mass) : meters * n(l.mass);
    const cost = l.unit === "pc" ? n(l.qty) * n(l.rate) : kg * n(l.rate);
    const g = gr(l);
    return { meters, kg, cost, gr: g, galv: l.galv ? kg * g : 0 };
  });
  const c = s.cust.map(l => {
    const cost = n(l.qty) * n(l.uc);
    const g = gr(l);
    return { cost, gr: g, galv: l.galv ? n(l.kg) * g : 0 };
  });
  const lab = s.lab.map(l => ({ cost: n(l.qty) * n(l.rate) }));
  const eq = s.eq.map(l => ({ cost: n(l.qty) * n(l.rate) }));
  const sub = s.sub.map(l => ({ cost: n(l.cost) }));
  const sum = a => a.reduce((x, y) => x + y.cost, 0);
  const t = {};
  t.steel = sum(m);
  t.cust = sum(c);
  t.galv = m.reduce((x, y) => x + y.galv, 0) + c.reduce((x, y) => x + y.galv, 0);
  t.lab = sum(lab);
  t.eq = sum(eq);
  t.sub = sum(sub);
  t.inst = s.lab.reduce((x, l, i) => x + (l.cat === "Installation" ? lab[i].cost : 0), 0);
  t.fab = t.lab - t.inst;
  t.kg = m.reduce((x, y) => x + y.kg, 0);
  t.meters = m.reduce((x, y) => x + y.meters, 0);
  t.direct = t.steel + t.cust + t.galv + t.lab + t.eq + t.sub;
  t.markup = (t.direct * n(s.markup)) / 100;
  t.sell = t.direct + t.markup;
  return { m, c, lab, eq, sub, t };
}

// vatRate: pass 0 (or falsy) when the company is not VAT registered -> VAT is zero and should not be shown.
export function calcEstimate(est, vatRate) {
  const cs = est.secs.map(s => calcSection(est, s));
  const t = { secs: cs.map(x => x.t.sell) };
  ["steel", "cust", "galv", "lab", "eq", "sub", "kg", "meters", "direct", "markup", "sell"].forEach(k => {
    t[k] = cs.reduce((x, y) => x + y.t[k], 0);
  });
  t.vat = vatRate ? (t.sell * n(vatRate)) / 100 : 0;
  t.final = t.sell + t.vat;
  return { cs, t };
}

export function nextEstimateNumber(existing) {
  const y = new Date().getFullYear();
  const prefix = `EST${y}-`;
  let max = 0;
  existing.forEach(e => {
    if (e.number && e.number.startsWith(prefix)) max = Math.max(max, parseInt(e.number.slice(prefix.length), 10) || 0);
  });
  return prefix + String(max + 1).padStart(3, "0");
}

// Material search: same token logic as the original platform
export function searchMaterials(materials, text, category, limit = 400) {
  const norm = s => String(s).toLowerCase()
    .replace(/(\d),(\d)/g, "$1.$2").replace(/[×*]/g, "x").replace(/\s+/g, " ")
    .replace(/(\d)\s?x\s?(?=\d)/g, "$1x").replace(/(\d)\s?x\s?(?=\d)/g, "$1x").trim();
  const synonyms = c =>
    /Round/.test(c) ? " chs circular" : /Square/.test(c) ? " square" : /Rectangular/.test(c) ? " rect rectangular" : /IPE/.test(c) ? " ipe beam" : "";
  const q = norm(text || "");
  const tokens = q.split(" ").filter(x => x && x !== "x");
  if (!tokens.length && !category) return [];
  const out = [];
  for (let i = 0; i < materials.length && out.length < limit; i++) {
    const m = materials[i];
    if (category && m.category !== category) continue;
    const hay = norm(`${m.name} ${m.category} ${m.code || ""}${synonyms(m.category)}`);
    if (tokens.every(t => hay.includes(t))) out.push([hay.includes(q) ? 0 : 1, m]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out.map(x => x[1]);
}

export function lineFormula(l, c) {
  const f = (v, d = 2) => (Number(v) || 0).toLocaleString("en-ZA", { minimumFractionDigits: d, maximumFractionDigits: d });
  if (l.unit === "pc") return `${f(l.qty)} × R${f(l.rate)} each`;
  return l.unit === "ea"
    ? `${f(l.qty)} ea × ${f(l.mass, 3)} kg = ${f(c.kg)} kg × R${f(l.rate)}`
    : `${f(l.len)} m × ${f(l.qty)} = ${f(c.meters)} m × ${f(l.mass, 3)} kg/m = ${f(c.kg)} kg × R${f(l.rate)}`;
}
