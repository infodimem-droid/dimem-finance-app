import React, { createContext, useContext, useState } from "react";
import { DEFAULT_TERMS_TEXT } from "./terms.js";
import { COLORS, Card, SectionTitle, Button, Label, inputStyle, stable} from "./ui.jsx";

export const BrandingContext = createContext({});
export const useBranding = () => useContext(BrandingContext);

// Remember the logo on this device so the sign-in page (shown before login) can display it.
export function cacheLogo(logo) {
  try { if (logo) localStorage.setItem("ledger-logo", logo); else localStorage.removeItem("ledger-logo"); } catch (e) { /* ignore */ }
}
export function cachedLogo() {
  try { return localStorage.getItem("ledger-logo") || ""; } catch (e) { return ""; }
}

// Shrink an uploaded picture so it stays small enough to store in the database.
function resizeImage(file, maxW, type) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("That file is not a picture"));
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        const ctx = c.getContext("2d");
        if (type === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL(type, 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function ImagePicker({ label, hint, value, onChange, maxW, type, previewStyle }) {
  const [err, setErr] = useState(null);
  async function pick(e) {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try { setErr(null); onChange(await resizeImage(f, maxW, type)); } catch (ex) { setErr(ex.message); }
  }
  return (
    <div style={{ flex: "1 1 280px", border: `1px solid ${COLORS.line}`, borderRadius: 12, padding: 14, background: COLORS.field }}>
      <Label>{label}</Label>
      <div style={{ minHeight: 70, display: "flex", alignItems: "center", justifyContent: "center", background: COLORS.paper, borderRadius: 8, padding: 8, marginBottom: 10 }}>
        {value ? <img src={value} alt={label} style={{ maxWidth: "100%", ...previewStyle }} /> : <span style={{ fontSize: 12, color: COLORS.textMute }}>None – nothing will print</span>}
      </div>
      {hint && <div style={{ fontSize: 11, color: COLORS.textMute, marginBottom: 8 }}>{hint}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <label className="ledger-btn" style={{ background: COLORS.brass, color: COLORS.onAccent, borderRadius: 999, padding: "8px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
          {value ? "Replace" : "Upload"}<input type="file" accept="image/*" onChange={pick} style={{ display: "none" }} />
        </label>
        {value && <Button variant="danger" onClick={() => onChange("")}>Remove</Button>}
      </div>
      {err && <div style={{ color: COLORS.rust, fontSize: 12, marginTop: 6 }}>{err}</div>}
    </div>
  );
}

export function BrandingTab({ branding, onSave, canEdit }) {
  const [b, setB] = useState(branding);
  const [saved, setSaved] = useState(false);
  const set = (k, v) => { setB({ ...b, [k]: v }); setSaved(false); };
  const T = stable("branding.jsx:T:67", ({ k, label, w = 240, area }) => (
    <div style={{ flex: `1 1 ${w}px` }}><Label>{label}</Label>
      {area ? <textarea disabled={!canEdit} style={{ ...inputStyle, minHeight: 70 }} value={b[k] ?? ""} onChange={e => set(k, e.target.value)} />
        : <input disabled={!canEdit} style={inputStyle} value={b[k] ?? ""} onChange={e => set(k, e.target.value)} />}
    </div>
  ));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Card>
        <SectionTitle sub="Everything here appears on your printed quotes, invoices, statements and reports. Remove any picture and it simply stops printing.">Pictures</SectionTitle>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
          <ImagePicker label="Logo" hint="Shown on the letterhead and the sign-in page." value={b.logo} onChange={v => canEdit && set("logo", v)} maxW={700} type="image/png" previewStyle={{ maxHeight: 90 }} />
          <ImagePicker label="Footer photo strip" hint="A wide picture at the bottom of every document." value={b.footer_strip} onChange={v => canEdit && set("footer_strip", v)} maxW={1600} type="image/jpeg" previewStyle={{ maxHeight: 70 }} />
          <ImagePicker label="QR code" hint="e.g. a QR linking to your website. Square works best." value={b.qr} onChange={v => canEdit && set("qr", v)} maxW={500} type="image/png" previewStyle={{ maxHeight: 90 }} />
        </div>
      </Card>
      <Card>
        <SectionTitle>Company details (letterhead)</SectionTitle>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <T k="name" label="Company name" /><T k="logo_tagline" label="Text under the logo" w={420} /><T k="est_line" label="Line under the services" w={260} /><T k="tagline" label="Tagline" /><T k="services" label="Services line" w={320} />
          <T k="address" label="Address" w={320} /><T k="contact" label="Contact line" w={320} /><T k="web" label="Website | email" w={320} /><T k="slogan" label="Footer slogan" w={320} />
        </div>
      </Card>
      <Card>
        <SectionTitle>Note on quotes and invoices</SectionTitle>
        <label style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}><input type="checkbox" disabled={!canEdit} checked={!!b.note_enabled} onChange={e => set("note_enabled", e.target.checked)} />Show this note</label>
        <textarea disabled={!canEdit} style={{ ...inputStyle, minHeight: 70 }} value={b.note_text ?? ""} onChange={e => set("note_text", e.target.value)} />
      </Card>
      <Card>
        <SectionTitle sub="Attached as the last pages of every new quotation, each page with your letterhead and footer. Switch it off and no quotation will carry terms (the person receiving the app can write their own).">Terms and conditions</SectionTitle>
        <label style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}><input type="checkbox" disabled={!canEdit} checked={b.terms_enabled !== false} onChange={e => set("terms_enabled", e.target.checked)} />Attach the terms and conditions to quotations (each quotation can still switch it off)</label>
        <textarea data-testid="terms-text" disabled={!canEdit} style={{ ...inputStyle, minHeight: 360, fontFamily: "IBM Plex Mono, monospace", fontSize: 12, lineHeight: 1.45 }} value={b.terms_text || DEFAULT_TERMS_TEXT} onChange={e => set("terms_text", e.target.value)} />
        <div style={{ fontSize: 12, color: COLORS.textMute, marginTop: 8, lineHeight: 1.6 }}>
          <b>How to edit:</b> <code># Title</code> the document title · <code>## Heading</code> a numbered clause heading · <code>* text</code> a numbered sub-clause (numbers are automatic, so you can add or remove freely) · <code>- text</code> a bullet · <code>**bold**</code> · plain lines are paragraphs.<br />
          <b>Filled in automatically:</b> <code>{"{{quote_ref}}"}</code> the quotation number, <code>{"{{client}}"}</code>, <code>{"{{project}}"}</code>, <code>{"{{date}}"}</code>, <code>{"{{payment_terms}}"}</code> the deposit and draws typed on each quotation, <code>{"{{pay_first}}"}</code>/<code>{"{{pay_last}}"}</code> their clause numbers, <code>{"{{signature}}"}</code> the signature block.
        </div>
        {canEdit && <div style={{ marginTop: 8 }}><Button variant="ghost" onClick={() => { if (window.confirm("Replace the text above with the standard DiMEM terms?")) set("terms_text", DEFAULT_TERMS_TEXT); }}>Load the standard DiMEM text</Button></div>}
      </Card>
      <Card>
        <SectionTitle>Banking details (shown on quotes and invoices)</SectionTitle>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <T k="bank" label="Bank" /><T k="branch_name" label="Branch name" /><T k="branch_code" label="Branch code" /><T k="account_number" label="Account number" />
        </div>
      </Card>
      {canEdit && <div style={{ display: "flex", gap: 12, alignItems: "center" }}><Button onClick={async () => { await onSave(b); setSaved(true); }}>Save branding</Button>{saved && <span style={{ color: COLORS.green, fontSize: 13 }}>Saved – all documents now use these.</span>}</div>}
    </div>
  );
}
