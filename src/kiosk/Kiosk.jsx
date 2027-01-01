import React, { useState, useEffect, useRef, useCallback } from "react";
import { createClient } from "@supabase/supabase-js";

// The kiosk has its own login session (separate from the Ledger) so both can be used in the same browser.
const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, { auth: { storageKey: "dimem-kiosk-auth", persistSession: true, autoRefreshToken: true } });
const QKEY = "dimem-kiosk-queue", DKEY = "dimem-kiosk-device";
const getDevice = () => { try { return localStorage.getItem(DKEY) || ""; } catch { return ""; } };
const loadQ = () => { try { return JSON.parse(localStorage.getItem(QKEY) || "[]"); } catch { return []; } };
const saveQ = q => { try { localStorage.setItem(QKEY, JSON.stringify(q)); } catch {} };
const isNetErr = e => !e || /fetch|network|load failed|timeout/i.test(String(e.message || e));
const pad = n => String(n).padStart(2, "0");
const GREEN = "#1f9d55", RED = "#d64545", AMBER = "#e0a100", BRAND = "#c8102e";

const css = `
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;user-select:none}
.k{min-height:100vh;min-height:100dvh;background:#1b1b1f;color:#fff;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:flex;flex-direction:column;align-items:center;padding:14px 16px calc(14px + env(safe-area-inset-bottom))}
.k h1{margin:0;font-size:15px;letter-spacing:.14em;text-transform:uppercase;color:#bbb;font-weight:600}
.clock{font-size:clamp(48px,16vw,84px);font-weight:700;letter-spacing:.02em;line-height:1;margin:6px 0 2px;font-variant-numeric:tabular-nums}
.date{color:#bbb;font-size:clamp(14px,4vw,19px);margin-bottom:10px}
.dots{display:flex;gap:12px;height:26px;margin:6px 0 12px;align-items:center}
.dot{width:18px;height:18px;border-radius:50%;background:#555}.dot.on{background:#fff}
.hint{color:#999;font-size:14px;height:20px;margin-bottom:6px}
.pad{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;width:100%;max-width:380px;flex:1;max-height:520px}
.pad button{border:0;border-radius:18px;background:#34343c;color:#fff;font-size:clamp(28px,8vw,40px);font-weight:600;min-height:64px;cursor:pointer}
.pad button:active{background:#56565f}
.pad .fn{background:#2a2a30;font-size:clamp(16px,4.6vw,22px);color:#ddd}
.pad .ok{background:${BRAND};font-size:clamp(20px,6vw,28px)}
.pad .ok:disabled{background:#5a2b33;color:#999}
.status{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;z-index:9}
.status .big{font-size:clamp(34px,10vw,56px);font-weight:800;margin-bottom:8px}
.status .name{font-size:clamp(26px,8vw,40px);font-weight:700;margin-bottom:6px}
.status .sub{font-size:clamp(17px,5vw,24px);opacity:.95;line-height:1.4}
.foot{margin-top:10px;font-size:12px;color:#888;display:flex;gap:14px;align-items:center}
.pill{display:inline-block;padding:2px 9px;border-radius:10px;font-size:12px;font-weight:600}
.login{width:100%;max-width:360px;margin-top:40px;display:flex;flex-direction:column;gap:12px}
.login input{font-size:18px;padding:14px;border-radius:12px;border:1px solid #444;background:#26262c;color:#fff;user-select:text}
.login button{font-size:18px;padding:14px;border-radius:12px;border:0;background:${BRAND};color:#fff;font-weight:700}
.err{color:#ff8a8a;font-size:14px}
`;

function useNow() { const [t, setT] = useState(new Date()); useEffect(() => { const i = setInterval(() => setT(new Date()), 1000); return () => clearInterval(i); }, []); return t; }
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default function Kiosk() {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState(null);
  const [roleOk, setRoleOk] = useState(true);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [qn, setQn] = useState(loadQ().length);
  const [dev, setDev] = useState(getDevice());
  const timer = useRef(null);
  const now = useNow();

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!session) return;
    sb.from("profiles").select("role").eq("id", session.user.id).maybeSingle().then(({ data }) => {
      const r = String(data?.role || "").toLowerCase();
      setRoleOk(["kiosk", "admin", "finance_manager"].includes(r));
    });
  }, [session]);
  useEffect(() => { // keep the screen awake
    let lock; const get = async () => { try { lock = await navigator.wakeLock?.request("screen"); } catch {} };
    get(); const v = () => document.visibilityState === "visible" && get(); document.addEventListener("visibilitychange", v);
    return () => { document.removeEventListener("visibilitychange", v); lock?.release?.(); };
  }, []);

  const sync = useCallback(async () => {
    let q = loadQ(); if (!q.length || !navigator.onLine) return;
    const rest = [];
    for (let i = 0; i < q.length; i++) {
      const { error } = await sb.rpc("clock_punch", { p_pin: q[i].pin, p_at: q[i].at, p_device: q[i].dev || null });
      if (error && isNetErr(error)) { rest.push(...q.slice(i)); break; }
    }
    saveQ(rest); setQn(rest.length);
  }, []);
  useEffect(() => {
    const on = () => { setOnline(true); sync(); }, off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    const i = setInterval(sync, 30000); sync();
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); clearInterval(i); };
  }, [sync, session]);

  const show = r => { setResult(r); clearTimeout(timer.current); timer.current = setTimeout(() => setResult(null), r.ms || 5000); };
  const press = d => { if (!busy && pin.length < 8) setPin(pin + d); };

  async function submit() {
    if (!pin || busy) return;
    setBusy(true);
    const code = pin, at = new Date().toISOString();
    try {
      const { data, error } = await sb.rpc("clock_punch", { p_pin: code, p_device: getDevice() || null });
      if (error) throw error;
      const hr = now.getHours(), greet = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
      if (data.status === "in") show({ color: GREEN, big: "CLOCKED IN", name: `${greet}, ${data.name}`, sub: `Time in: ${data.time}${data.missed_out ? "\nYou did not clock out last time – please tell the office." : ""}` });
      else if (data.status === "out") show({ color: BRAND, big: "CLOCKED OUT", name: `Goodbye, ${data.name}`, sub: `In ${data.in}   ·   Out ${data.time}\nWorked today: ${Number(data.day_total).toFixed(2)} hours\n(${data.lunch} min lunch deducted)`, ms: 7000 });
      else if (data.status === "too_soon") show({ color: AMBER, big: "ALREADY DONE", name: data.name, sub: `You clocked in at ${data.time}.\nWait a minute before clocking out.` });
      else if (data.status === "locked") show({ color: RED, big: "TOO MANY TRIES", sub: "Wait 2 minutes and try again." });
      else show({ color: RED, big: "WRONG CODE", sub: "Please try again." , ms: 3000 });
    } catch (e) {
      if (isNetErr(e)) { const q = loadQ(); q.push({ pin: code, at, dev: getDevice() }); saveQ(q); setQn(q.length); show({ color: AMBER, big: "SAVED", name: "No signal", sub: `Your punch was saved at ${pad(now.getHours())}:${pad(now.getMinutes())} on this phone\nand will be sent when the signal is back.`, ms: 6000 }); }
      else show({ color: RED, big: "ERROR", sub: String(e.message || e) + "\nTell the office.", ms: 8000 });
    }
    setPin(""); setBusy(false);
  }

  if (!ready) return <div className="k"><style>{css}</style></div>;
  if (!session || !roleOk) return <Login roleOk={roleOk} />;
  return (
    <div className="k">
      <style>{css}</style>
      <h1>DiMEM Workshop Clock</h1>
      <div className="clock">{pad(now.getHours())}:{pad(now.getMinutes())}<span style={{ fontSize: "0.35em", color: "#888" }}>:{pad(now.getSeconds())}</span></div>
      <div className="date">{DAYS[now.getDay()]}, {now.getDate()} {MONTHS[now.getMonth()]} {now.getFullYear()}</div>
      <div className="dots">{pin.length ? [...pin].map((_, i) => <span key={i} className="dot on" />) : <span className="hint">Enter your code, then press OK</span>}</div>
      <div className="pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(d => <button key={d} onClick={() => press(d)}>{d}</button>)}
        <button className="fn" onClick={() => setPin("")}>Clear</button>
        <button onClick={() => press("0")}>0</button>
        <button className="fn" onClick={() => setPin(pin.slice(0, -1))}>⌫</button>
        <button className="ok" disabled={!pin || busy} onClick={submit} style={{ gridColumn: "1 / -1" }}>{busy ? "…" : "OK"}</button>
      </div>
      <div className="foot">
        <span className="pill" style={{ background: online ? "#17472b" : "#5b4300", color: online ? "#6ee7a0" : "#ffd45e" }}>{online ? "● Online" : "● Offline"}</span>
        {qn > 0 && <span className="pill" style={{ background: "#5b4300", color: "#ffd45e" }}>{qn} waiting to send</span>}
        <a href="#" onClick={e => { e.preventDefault(); const n = window.prompt("Name of this phone / place (e.g. Workshop, Site Caledon). Leave empty to keep.\nType LOGOUT to log this phone out.", getDevice()); if (n === null) return; if (n.trim().toUpperCase() === "LOGOUT") { sb.auth.signOut(); return; } try { if (n.trim()) localStorage.setItem(DKEY, n.trim()); } catch {} setDev(getDevice()); }} style={{ color: "#666", textDecoration: "none" }}>⚙</a>
        {dev && <span>{dev}</span>}
      </div>
      {result && <div className="status" style={{ background: result.color }} onClick={() => setResult(null)}>
        <div className="big">{result.big}</div>
        {result.name && <div className="name">{result.name}</div>}
        <div className="sub" style={{ whiteSpace: "pre-line" }}>{result.sub}</div>
      </div>}
    </div>
  );
}

function Login({ roleOk }) {
  const [email, setEmail] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function go(e) {
    e.preventDefault(); setBusy(true); setErr("");
    const { error } = await sb.auth.signInWithPassword({ email, password: pw });
    if (error) setErr(error.message);
    setBusy(false);
  }
  return (
    <div className="k"><style>{css}</style>
      <h1>DiMEM Workshop Clock</h1>
      <form className="login" onSubmit={go}>
        <div style={{ color: "#bbb", textAlign: "center" }}>Set up this phone (one time)</div>
        {!roleOk && <div className="err">This login is not a "Kiosk" user. Ask the admin to set its role to Kiosk.</div>}
        <input type="email" placeholder="Kiosk e-mail" value={email} onChange={e => setEmail(e.target.value)} autoCapitalize="none" />
        <input type="password" placeholder="Password" value={pw} onChange={e => setPw(e.target.value)} />
        {err && <div className="err">{err}</div>}
        <button disabled={busy}>{busy ? "…" : "Sign in"}</button>
        {!roleOk && <button type="button" style={{ background: "#444" }} onClick={() => sb.auth.signOut()}>Use another login</button>}
      </form>
    </div>
  );
}
