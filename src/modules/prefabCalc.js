// Pure calculation logic for the Prefab estimator (no React / no Supabase).
import { PRESETS } from "../data/prefabLibrary.js";
export { PRESETS };

const n = v => Number(v) || 0;
export const PF_UNITS = ["pcs", "m", "m2", "m3", "box", "kg", "t", "set", "lot", "day", "h", "l", "pers", "roll", "pack"];
export const PF_UNIT_LABEL = { m2: "m²", m3: "m³", h: "h", l: "L", pers: "pers." };
export const PF_CURS = { ZAR: { sym: "R", dec: 2 }, USD: { sym: "$", dec: 2 }, EUR: { sym: "€", dec: 2 }, CDF: { sym: "FC", dec: 0 } };
export const PF_LEVELS = { "": "—", g: "Ground floor", f1: "1st floor", f2: "2nd floor", f3: "3rd floor", f4: "4th floor", adj: "Adjacent house", annex: "Annex", roof: "Roof level" };
export const DEFAULT_RATES = { USD: 1, ZAR: 15, CDF: 2800, EUR: 0.92 };

let _id = 0;
export const pid = () => `${Date.now().toString(36)}${(_id++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export const pfUnitLabel = u => PF_UNIT_LABEL[u] || u;

// library item [qty, unit, fr, en, price, flags] -> estimate line
export function libItemToLine(a, lang, scale) {
  const [q, u, fr, en, p, fl = ""] = a;
  let qq = q;
  if (fl.includes("s") && scale && scale !== 1) qq = ["m", "m2", "m3", "kg", "l", "h"].includes(u) ? Math.round(q * scale * 10) / 10 : Math.ceil(q * scale);
  return { id: pid(), q: qq, u, desc: (lang === "fr" ? fr : en) + (fl.includes("q") ? (lang === "fr" ? " [prix sur demande]" : " [price to be quoted]") : ""), p, on: true, o: fl.includes("o"), n: fl.includes("n") };
}
export function libToSection(lib, lang, scale, cur) {
  return { id: pid(), key: lib.key || "", name: lang === "fr" ? (lib.name_fr || lib.fr) : (lib.name_en || lib.en), cur: cur || "ZAR", open: true, items: (lib.items || lib.it).map(a => libItemToLine(a, lang, scale)) };
}
export const blankLine = () => ({ id: pid(), q: 1, u: "pcs", desc: "", p: 0, on: true, o: false, n: false });
export const blankSection = (name, cur) => ({ id: pid(), key: "", name: name || "New section", cur: cur || "ZAR", open: true, items: [blankLine()] });

// steel material (from the Steel Costing price list) -> estimate line
export function steelToLine(m, cur, rates) {
  const unit = m.unit === "ea" ? "ea" : m.unit === "pc" ? "pc" : "m";
  const price = convert(n(m.price), "ZAR", cur, rates);
  return {
    id: pid(), q: 1, u: "pcs", desc: m.name + (m.code ? ` (${m.code})` : ""), p: Math.round(price * 100) / 100, on: true, o: false, n: false,
    st: { kind: unit, len: unit === "m" ? 6 : unit === "ea" ? n(m.len) : 0, mass: n(m.mass), cat: m.category },
  };
}

export function makeUnit(presetId, scale, level, qty, name, lang, library, cur) {
  const p = PRESETS.find(x => x.id === presetId) || PRESETS[PRESETS.length - 1];
  const byKey = Object.fromEntries((library || []).map(l => [l.key, l]));
  return {
    id: pid(), name: name || (lang === "fr" ? p.fr : p.en), level: level || "", qty: qty || 1,
    secs: p.secs.filter(k => byKey[k]).map(k => libToSection(byKey[k], lang, scale, cur)),
  };
}

export const emptyData = () => ({ lang: "en", rates: { ...DEFAULT_RATES }, markup: 0, discount: 0, altCur: "USD", units: [] });

export function convert(v, from, to, rates) {
  const r = c => n(rates?.[c]) || 1;
  return (v / r(from)) * r(to);
}

export const lineTotal = it => {
  if (!it.on) return 0;
  const st = it.st;
  if (!st) return n(it.q) * n(it.p);
  if (st.kind === "m") return n(it.q) * n(st.len) * n(st.mass) * n(it.p);
  if (st.kind === "ea") return n(it.q) * n(st.mass) * n(it.p);
  return n(it.q) * n(it.p);
};
export const lineKg = it => {
  if (!it.on || !it.st) return 0;
  const st = it.st;
  if (st.kind === "m") return n(it.q) * n(st.len) * n(st.mass);
  if (st.kind === "ea" || st.kind === "pc") return n(it.q) * n(st.mass);
  return 0;
};
export const secTotal = s => s.items.reduce((a, i) => a + lineTotal(i), 0);
export const secKg = s => s.items.reduce((a, i) => a + lineKg(i), 0);

// All money in ZAR (the Ledger's currency). Sections can be priced in other currencies and are converted with the estimate's rates.
export function calcPrefab(est, vatRate) {
  const rates = est.rates;
  const markup = n(est.markup) / 100, disc = n(est.discount) / 100;
  const factor = (1 + markup) * (1 - disc);
  const units = est.units.map(u => {
    const secs = u.secs.map(s => ({ own: secTotal(s), zar: convert(secTotal(s), s.cur, "ZAR", rates), kg: secKg(s) }));
    const one = secs.reduce((a, s) => a + s.zar, 0);
    return { secs, one, all: one * (n(u.qty) || 1) };
  });
  const sub = units.reduce((a, u) => a + u.all, 0);
  const mk = sub * markup, g = sub + mk, dc = g * disc, net = g - dc, vat = net * n(vatRate) / 100;
  const kg = est.units.reduce((a, u, i) => a + units[i].secs.reduce((x, s) => x + s.kg, 0) * (n(u.qty) || 1), 0);
  return { units, sub, mk, g, dc, net, vat, final: net + vat, factor, kg };
}

export function nextPrefabNumber(list, prefix = "PF") {
  const y = new Date().getFullYear();
  let max = 0;
  list.forEach(e => { const m = String(e.number || "").match(new RegExp("^" + prefix + "(\\d{4})-(\\d+)")); if (m && +m[1] === y) max = Math.max(max, +m[2]); });
  return `${prefix}${y}-${String(max + 1).padStart(3, "0")}`;
}

export function fmtCur(v, cur) {
  const c = PF_CURS[cur] || PF_CURS.ZAR;
  const s = new Intl.NumberFormat("en-ZA", { minimumFractionDigits: c.dec, maximumFractionDigits: c.dec }).format(v || 0).replace(/\u00a0/g, " ");
  return `${c.sym} ${s}`;
}
