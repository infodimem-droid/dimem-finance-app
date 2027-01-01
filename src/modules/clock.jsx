import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { COLORS, Card, SectionTitle, StatBlock, Button, Label, Badge, Th, Td, inputStyle, todayISO } from "../ui.jsx";

const pad = n => String(n).padStart(2, "0");
const toLocalInput = iso => { if (!iso) return ""; const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromLocalInput = v => (v ? new Date(v).toISOString() : null);
const hm = iso => { if (!iso) return "—"; const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

// HR > Workshop clock: punch codes, lunch setting, log of punches (they feed the timesheets automatically).
export default function ClockTab({ employees, canEdit, reload, setMsg }) {
  const [settings, setSettings] = useState({ lunch_minutes: 60, lunch_after_hours: 4.5, min_gap_minutes: 2, require_photo: true, photo_days: 45, whatsapp_number: "" });
  const [urls, setUrls] = useState({});
  const [big, setBig] = useState(null);
  const [punches, setPunches] = useState([]);
  const [from, setFrom] = useState(addDays(todayISO(), -13));
  const [to, setTo] = useState(todayISO());
  const [empF, setEmpF] = useState("");
  const [pins, setPins] = useState({});
  const [edits, setEdits] = useState({});
  const [manual, setManual] = useState({ employee_id: "", inn: "", out: "" });
  const active = employees.filter(e => (e.status || "Active") === "Active");
  const kioskUrl = `${window.location.origin}/kiosk.html`;

  async function load() {
    const s = await supabase.from("clock_settings").select("*").eq("id", 1).maybeSingle();
    if (s.error) setMsg("Workshop clock tables not found – has the Phase 15 SQL been run? (" + s.error.message + ")");
    else if (s.data) setSettings(s.data);
    const p = await supabase.from("time_punches").select("*").gte("work_date", from).lte("work_date", to).order("clock_in", { ascending: false });
    if (!p.error) {
      setPunches(p.data || []);
      const paths = [...new Set((p.data || []).flatMap(x => [x.in_photo, x.out_photo]).filter(Boolean))];
      if (paths.length) { const r = await supabase.storage.from("clock-photos").createSignedUrls(paths, 7 * 24 * 3600); setUrls(Object.fromEntries((r.data || []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl]))); } else setUrls({});
    }
    setEdits({});
    purgeOld(s.data?.photo_days ?? 45);
  }
  async function purgeOld(days) { // photos older than the retention period are deleted automatically
    if (!canEdit || !(days > 0)) return;
    const cutoff = addDays(todayISO(), -Math.round(days));
    const old = await supabase.from("time_punches").select("id,in_photo,out_photo").lt("work_date", cutoff).or("in_photo.not.is.null,out_photo.not.is.null").limit(200);
    if (old.error || !old.data?.length) return;
    const paths = old.data.flatMap(x => [x.in_photo, x.out_photo]).filter(Boolean);
    if (paths.length) await supabase.storage.from("clock-photos").remove(paths);
    await supabase.from("time_punches").update({ in_photo: null, out_photo: null }).in("id", old.data.map(x => x.id));
  }
  useEffect(() => { load(); }, [from, to]);
  useEffect(() => { setPins(Object.fromEntries(employees.map(e => [e.id, e.punch_pin || ""]))); }, [employees]);

  const name = id => employees.find(e => e.id === id)?.full_name || "—";
  const shown = punches.filter(p => !empF || p.employee_id === empF);
  const today = todayISO();
  const inNow = punches.filter(p => p.work_date === today && !p.clock_out);

  async function saveSettings() {
    const { error } = await supabase.from("clock_settings").upsert({ id: 1, lunch_minutes: Math.round(+settings.lunch_minutes || 0), lunch_after_hours: +settings.lunch_after_hours || 0, min_gap_minutes: Math.round(+settings.min_gap_minutes || 0), require_photo: !!settings.require_photo, photo_days: Math.max(1, Math.round(+settings.photo_days || 45)), whatsapp_number: String(settings.whatsapp_number || "").replace(/[^\d]/g, ""), updated_at: new Date().toISOString() });
    setMsg(error ? "Save failed: " + error.message : "Clock settings saved. They apply to punches made from now on; earlier punches keep the lunch they were made with (you can edit a punch below).");
  }
  const genPin = id => {
    const used = new Set(Object.values(pins).filter(Boolean));
    let p; do { p = String(Math.floor(1000 + Math.random() * 9000)); } while (used.has(p));
    setPins({ ...pins, [id]: p });
  };
  async function savePins() {
    const dup = Object.entries(pins).filter(([, v]) => v).map(([, v]) => v);
    if (new Set(dup).size !== dup.length) { setMsg("Two employees have the same code. Every code must be different."); return; }
    let bad = 0;
    for (const e of employees) {
      const v = (pins[e.id] || "").trim();
      if (v !== (e.punch_pin || "")) {
        const { error } = await supabase.from("employees").update({ punch_pin: v || null }).eq("id", e.id);
        if (error) { bad++; setMsg("Could not save a code: " + error.message + " — has the Phase 15 SQL been run?"); }
      }
    }
    if (!bad) { setMsg("Punch codes saved."); reload(); }
  }
  const ed = (p, f) => (edits[p.id] && edits[p.id][f] !== undefined ? edits[p.id][f] : f === "in" ? toLocalInput(p.clock_in) : f === "out" ? toLocalInput(p.clock_out) : p.lunch_minutes ?? "");
  const setEd = (p, f, v) => setEdits({ ...edits, [p.id]: { ...(edits[p.id] || {}), [f]: v } });
  async function saveRow(p) {
    const e = edits[p.id]; if (!e) return;
    const row = {};
    if (e.in !== undefined) row.clock_in = fromLocalInput(e.in);
    if (e.out !== undefined) row.clock_out = fromLocalInput(e.out);
    if (e.lunch !== undefined) row.lunch_minutes = e.lunch === "" ? 0 : Math.round(+e.lunch);
    const { error } = await supabase.from("time_punches").update({ ...row, source: p.source === "kiosk" ? "kiosk (edited)" : p.source }).eq("id", p.id);
    setMsg(error ? "Save failed: " + error.message : "Punch updated – the timesheet was updated too.");
    load();
  }
  async function delRow(p) {
    if (!window.confirm(`Delete this punch of ${name(p.employee_id)}? The timesheet for the day is recalculated.`)) return;
    const { error } = await supabase.from("time_punches").delete().eq("id", p.id);
    setMsg(error ? "Delete failed: " + error.message : "Punch deleted."); load();
  }
  async function addManual() {
    if (!manual.employee_id || !manual.inn) { setMsg("Choose the employee and the time in."); return; }
    const row = { employee_id: manual.employee_id, clock_in: fromLocalInput(manual.inn), clock_out: fromLocalInput(manual.out), source: "manual", work_date: manual.inn.slice(0, 10) };
    const { error } = await supabase.from("time_punches").insert(row);
    setMsg(error ? "Could not add: " + error.message : "Punch added."); setManual({ employee_id: "", inn: "", out: "" }); load();
  }

  const wa = (p, k, u) => {
    const num = String(settings.whatsapp_number || "").replace(/\D/g, "");
    const txt = `DiMEM clock – ${name(p.employee_id)} – ${k.toUpperCase()} ${hm(k === "in" ? p.clock_in : p.clock_out)} on ${p.work_date}${p.in_device ? " (" + p.in_device + ")" : ""}\nPhoto: ${u}`;
    window.open(`https://wa.me/${num}?text=${encodeURIComponent(txt)}`, "_blank");
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {big && (
        <div onClick={() => setBig(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.8)", zIndex: 50, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}>
          <img src={big.u} alt="" style={{ maxWidth: "90vw", maxHeight: "70vh", borderRadius: 10 }} />
          <div style={{ color: "#fff", fontSize: 14 }}>{name(big.p.employee_id)} · {big.k.toUpperCase()} {hm(big.k === "in" ? big.p.clock_in : big.p.clock_out)} · {big.p.work_date}</div>
          <Button onClick={e => { e.stopPropagation(); wa(big.p, big.k, big.u); }}>Send on WhatsApp</Button>
        </div>
      )}
      <Card>
        <SectionTitle sub="The phone in the workshop. Employees type their code to clock in and out; the hours (minus lunch) go straight into the Timesheets.">Workshop clock (phone)</SectionTitle>
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div style={{ flex: "1 1 320px", fontSize: 13, lineHeight: 1.6 }}>
            <b>Set up the phone (once):</b>
            <ol style={{ margin: "4px 0 0 18px", padding: 0 }}>
              <li>In Supabase → Authentication → Users → <i>Add user</i>: an e-mail and password for the phone (tick “Auto confirm”). Then in the <b>Users</b> tab here set its role to <b>Kiosk</b>.</li>
              <li>On the phone, open Chrome and go to <b className="ledger-mono">{kioskUrl}</b></li>
              <li>Sign in with the kiosk e-mail/password, then Chrome menu ⋮ → <i>Add to Home screen</i> / <i>Install app</i>.</li>
              <li>Tap the small ⚙ at the bottom of the phone and give it a name (e.g. “Workshop”, “Site Caledon”). You can set up 2 or 3 phones the same way – use the same kiosk login or one each. Punches from any phone go to the same employee and the same timesheet.</li>
              <li>Give each employee a code below, and leave the phone charging on its stand.</li>
            </ol>
          </div>
          <div style={{ display: "flex", gap: 24 }}>
            <StatBlock label="In the workshop now" value={String(inNow.length)} color={COLORS.green} />
          </div>
        </div>
        {inNow.length > 0 && <div style={{ marginTop: 8, fontSize: 13 }}>{inNow.map(p => <Badge key={p.id} color={COLORS.green}>{name(p.employee_id)} · in {hm(p.clock_in)}</Badge>)}</div>}
      </Card>

      <Card>
        <SectionTitle sub="Lunch is deducted automatically from every shift that is long enough.">Lunch and rules</SectionTitle>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "0 0 170px" }}><Label>Lunch length (minutes)</Label><input type="number" min="0" step="5" style={inputStyle} disabled={!canEdit} value={settings.lunch_minutes} onChange={e => setSettings({ ...settings, lunch_minutes: e.target.value })} /></div>
          <div style={{ flex: "0 0 230px" }}><Label>Deduct lunch only if shift is at least (hours)</Label><input type="number" min="0" step="0.5" style={inputStyle} disabled={!canEdit} value={settings.lunch_after_hours} onChange={e => setSettings({ ...settings, lunch_after_hours: e.target.value })} /></div>
          <div style={{ flex: "0 0 200px" }}><Label>Ignore a 2nd tap within (minutes)</Label><input type="number" min="0" style={inputStyle} disabled={!canEdit} value={settings.min_gap_minutes} onChange={e => setSettings({ ...settings, min_gap_minutes: e.target.value })} /></div>
          {canEdit && <Button onClick={saveSettings}>Save</Button>}
        </div>
        <div style={{ fontSize: 12, color: COLORS.textMute, marginTop: 6 }}>Example: in 07:00, out 16:30, lunch 60 min → 9.5 − 1 = 8.5 hours. Weekdays: hours above a normal day go to Overtime (1.5×); Saturday, Sunday and public holidays are paid at the overtime rates automatically.</div>
      </Card>

      <Card>
        <SectionTitle sub="The phone takes a photo of the person at every clock-in and clock-out, so nobody can clock for a colleague.">Photo check</SectionTitle>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, flex: "1 1 260px" }}><input type="checkbox" disabled={!canEdit} checked={!!settings.require_photo} onChange={e => setSettings({ ...settings, require_photo: e.target.checked })} />No photo, no clock-in (the phone refuses if the camera is blocked)</label>
          <div style={{ flex: "0 0 190px" }}><Label>Delete photos after (days)</Label><input type="number" min="1" style={inputStyle} disabled={!canEdit} value={settings.photo_days} onChange={e => setSettings({ ...settings, photo_days: e.target.value })} /></div>
          <div style={{ flex: "0 0 240px" }}><Label>WhatsApp number (e.g. 27821234567)</Label><input style={inputStyle} disabled={!canEdit} value={settings.whatsapp_number || ""} onChange={e => setSettings({ ...settings, whatsapp_number: e.target.value })} /></div>
          {canEdit && <Button onClick={saveSettings}>Save</Button>}
        </div>
        <div style={{ fontSize: 12, color: COLORS.textMute, marginTop: 6 }}>Photos are kept privately in The Ledger and shown next to each punch below. A dark photo (camera covered) is flagged. “WhatsApp” on a punch opens WhatsApp with a private link to the photo, ready to send to the number above.</div>
      </Card>

      <Card>
        <SectionTitle sub="Each code must be different (4 digits recommended). Employees with no code cannot clock in." right={canEdit && <Button onClick={savePins}>Save codes</Button>}>Punch codes</SectionTitle>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><Th>Employee</Th><Th>Code</Th><Th></Th></tr></thead>
          <tbody>{active.map(e => (
            <tr key={e.id}><Td>{e.full_name}</Td>
              <Td><input inputMode="numeric" maxLength={8} style={{ ...inputStyle, width: 110, fontFamily: "monospace", letterSpacing: 2 }} disabled={!canEdit} value={pins[e.id] || ""} onChange={ev => setPins({ ...pins, [e.id]: ev.target.value.replace(/\D/g, "") })} /></Td>
              <Td>{canEdit && <Button variant="secondary" style={{ padding: "3px 10px" }} onClick={() => genPin(e.id)}>Generate</Button>}</Td></tr>
          ))}</tbody>
        </table></div>
      </Card>

      <Card>
        <SectionTitle sub="Edit a time if someone forgot to clock out – the timesheet follows automatically.">Punch log</SectionTitle>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
          <div><Label>From</Label><input type="date" style={inputStyle} value={from} onChange={e => setFrom(e.target.value)} /></div>
          <div><Label>To</Label><input type="date" style={inputStyle} value={to} onChange={e => setTo(e.target.value)} /></div>
          <div style={{ minWidth: 200 }}><Label>Employee</Label><select style={inputStyle} value={empF} onChange={e => setEmpF(e.target.value)}><option value="">All</option>{employees.map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}</select></div>
        </div>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><Th>Date</Th><Th>Employee</Th><Th>Time in</Th><Th>Time out</Th><Th>Photos</Th><Th>Phone</Th><Th right>Lunch (min)</Th><Th right>Net hours</Th><Th></Th></tr></thead>
          <tbody>
            {shown.map(p => (
              <tr key={p.id} style={!p.clock_out && p.work_date !== today ? { background: "rgba(214,69,69,.08)" } : null}>
                <Td>{p.work_date}</Td><Td>{name(p.employee_id)}{p.source && p.source !== "kiosk" && <span style={{ fontSize: 11, color: COLORS.textMute }}> ({p.source})</span>}</Td>
                <Td><input type="datetime-local" style={{ ...inputStyle, width: 200, padding: "4px 6px" }} disabled={!canEdit} value={ed(p, "in")} onChange={e => setEd(p, "in", e.target.value)} /></Td>
                <Td><input type="datetime-local" style={{ ...inputStyle, width: 200, padding: "4px 6px" }} disabled={!canEdit} value={ed(p, "out")} onChange={e => setEd(p, "out", e.target.value)} />{!p.clock_out && <div style={{ fontSize: 11, color: p.work_date === today ? COLORS.green : COLORS.rust }}>{p.work_date === today ? "still in" : "did not clock out – enter the time"}</div>}</Td>
                <Td>{["in", "out"].map(k => { const path = p[k + "_photo"], u = path && urls[path]; return u ? <img key={k} src={u} alt={k} title={k.toUpperCase()} onClick={() => setBig({ u, p, k })} style={{ width: 46, height: 46, objectFit: "cover", borderRadius: 6, marginRight: 4, cursor: "pointer", border: `1px solid ${COLORS.line}` }} /> : <span key={k} style={{ fontSize: 11, color: (k === "in" || p.clock_out) ? COLORS.rust : COLORS.textMute, marginRight: 6 }}>{k === "out" && !p.clock_out ? "" : `no ${k} photo`}</span>; })}{p.photo_flag && <div style={{ fontSize: 11, color: COLORS.rust }}>⚠ {p.photo_flag}</div>}</Td>
                <Td><span style={{ fontSize: 12 }}>{p.in_device || "—"}{p.out_device && p.out_device !== p.in_device ? ` → ${p.out_device}` : ""}</span></Td>
                <Td right><input type="number" style={{ ...inputStyle, width: 70, textAlign: "right", padding: "4px 6px" }} disabled={!canEdit} value={ed(p, "lunch")} onChange={e => setEd(p, "lunch", e.target.value)} /></Td>
                <Td right><b>{p.hours != null ? Number(p.hours).toFixed(2) : "—"}</b></Td>
                <Td style={{ whiteSpace: "nowrap" }}>{canEdit && <>{edits[p.id] && <Button style={{ padding: "3px 10px", marginRight: 6 }} onClick={() => saveRow(p)}>Save</Button>}<Button variant="danger" style={{ padding: "3px 10px" }} onClick={() => delRow(p)}>Delete</Button></>}</Td>
              </tr>
            ))}
            {!shown.length && <tr><Td><span style={{ color: COLORS.textMute }}>No punches in this period.</span></Td></tr>}
          </tbody>
        </table></div>
        {canEdit && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginTop: 14, paddingTop: 12, borderTop: `1px dashed ${COLORS.line}` }}>
            <div style={{ minWidth: 200 }}><Label>Add a missed punch – employee</Label><select style={inputStyle} value={manual.employee_id} onChange={e => setManual({ ...manual, employee_id: e.target.value })}><option value="">Choose…</option>{active.map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}</select></div>
            <div><Label>Time in</Label><input type="datetime-local" style={inputStyle} value={manual.inn} onChange={e => setManual({ ...manual, inn: e.target.value })} /></div>
            <div><Label>Time out</Label><input type="datetime-local" style={inputStyle} value={manual.out} onChange={e => setManual({ ...manual, out: e.target.value })} /></div>
            <Button variant="secondary" onClick={addManual}>+ Add punch</Button>
          </div>
        )}
      </Card>
    </div>
  );
}
