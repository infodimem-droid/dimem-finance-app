import React, { useState, useLayoutEffect, useRef, useContext, createContext } from "react";
import { createPortal } from "react-dom";

// Page size used for the terms pages: A4 proportions at 720 px wide, so the layout is identical on screen, in print and in the PDF.
export const TC_W = 720, TC_H = 1018;
const FS = 10, LH = 1.38;
// The terms are always fitted on at most MAX_PAGES pages: text is scaled down in steps until they fit.
const MAX_PAGES = 3, SCALES = [1, 0.96, 0.92, 0.88, 0.85, 0.82, 0.79, 0.76];
const Scale = createContext(1);

function Rich({ text }) {
  const parts = String(text || "").split(/(\*\*[^*]+\*\*)/g);
  return <>{parts.map((p, i) => p.startsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : <React.Fragment key={i}>{p}</React.Fragment>)}</>;
}

function SignatureBlock({ witness }) {
  const k = useContext(Scale), FS = 10 * k;
  const line = { borderBottom: "1px solid #444", height: 16 };
  const lbl = { fontSize: 9, color: "#555", marginTop: 2 };
  return (
    <div style={{ marginTop: 10, fontSize: FS }}>
      <div>Signed at <span style={{ display: "inline-block", width: 150, borderBottom: "1px solid #444" }} /> on this <span style={{ display: "inline-block", width: 40, borderBottom: "1px solid #444" }} /> day of <span style={{ display: "inline-block", width: 120, borderBottom: "1px solid #444" }} /> 20<span style={{ display: "inline-block", width: 24, borderBottom: "1px solid #444" }} />.</div>
      <div style={{ marginTop: 6, fontWeight: 600 }}>For and on behalf of the Client:</div>
      <div style={{ display: "flex", gap: 30, marginTop: 20 }}>
        <div style={{ flex: 1 }}><div style={line} /><div style={lbl}>Authorised Client Representative</div></div>
        <div style={{ flex: 1 }}><div style={line} /><div style={lbl}>Name</div></div>
        <div style={{ flex: 1 }}><div style={line} /><div style={lbl}>Signature</div></div>
      </div>
      {witness ? (
        <div style={{ display: "flex", gap: 30, marginTop: 22 }}>
          <div style={{ flex: 1 }}><div style={line} /><div style={lbl}>Witness – full name</div></div>
          <div style={{ flex: 1 }}><div style={line} /><div style={lbl}>Witness – signature</div></div>
          <div style={{ flex: 1 }}><div style={line} /><div style={lbl}>Date</div></div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 30, marginTop: 22 }}>
          <div style={{ flex: 1 }}><div style={line} /><div style={lbl}>Date</div></div>
          <div style={{ flex: 2 }} />
        </div>
      )}
    </div>
  );
}

export function TermsBlock({ b }) {
  const k = useContext(Scale), FS = 10 * k;
  const base = { fontSize: FS, lineHeight: LH, color: "#222", textAlign: "justify" };
  if (b.kind === "title") return <div style={{ fontSize: 13 * k, fontWeight: 800, textAlign: "center", margin: "4px 0 8px", padding: "6px 8px", letterSpacing: 0.3, borderTop: "2px solid #111", borderBottom: "2px solid #9A3B22", backgroundColor: "#dadfe3", backgroundImage: "linear-gradient(#e9ecef, #cdd3d8)", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>{b.text}</div>;
  if (b.kind === "heading") return <div style={{ fontSize: 11.5 * k, fontWeight: 800, margin: 0, paddingTop: 7, paddingBottom: 2 }}>{b.num} {b.text}</div>;
  if (b.kind === "item") return <div style={{ ...base, display: "flex", gap: 6, paddingBottom: 2 }}><span style={{ width: 28, flex: "none" }}>{b.num}</span><span><Rich text={b.text} />{b.pay && <div style={{ fontSize: 14 * k, fontWeight: 800, color: "#111", margin: "3px 0 2px", padding: "2px 8px", borderLeft: "3px solid #9A3B22", background: "#eef0f2", display: "table", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>{b.pay}</div>}</span></div>;
  if (b.kind === "bullet") return <div style={{ ...base, display: "flex", gap: 6, paddingLeft: 34, paddingBottom: 1 }}><span>•</span><span><Rich text={b.text} /></span></div>;
  if (b.kind === "signature") return <SignatureBlock witness={!!b.witness} />;
  return <div style={{ ...base, paddingBottom: 3 }}><Rich text={b.text} /></div>;
}

function Page({ header, headerH, footer, footerH, children, bodyRef, last }) {
  return (
    <div className="tc-page" style={{ width: TC_W, height: TC_H, boxSizing: "border-box", margin: "0 auto", padding: "12px 22px 10px", display: "flex", flexDirection: "column", background: "#fff", overflow: "hidden", breakAfter: last ? "auto" : "page", pageBreakAfter: last ? "auto" : "always", fontFamily: "'Inter', sans-serif", textRendering: "geometricPrecision", fontKerning: "none" }}>
      {header && <div style={{ height: headerH || 128, flex: "none", overflow: "hidden" }}>{header}</div>}
      <div ref={bodyRef} style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>{children}</div>
      <div style={{ height: footerH || 136, flex: "none", overflow: "hidden" }}>{footer}</div>
    </div>
  );
}

// Lays the terms out over as many fixed A4 pages as needed. Every page carries the letterhead and the branded footer.
export function TermsPages({ blocks, header, headerH, footer, footerH }) {
  const [pages, setPages] = useState(null);
  const [tick, setTick] = useState(0);
  const [si, setSi] = useState(0);
  const scale = SCALES[si];
  const mRef = useRef(null), bodyRef = useRef(null), bodyRef2 = useRef(null);
  const key = JSON.stringify(blocks);
  useLayoutEffect(() => { setSi(0); }, [key, footerH]);

  useLayoutEffect(() => {
    const m = mRef.current, body = bodyRef.current, body2 = bodyRef2.current; if (!m || !body || !body2) return;
    const aFirst = Math.floor(body.clientHeight * 0.97) - 4, aRest = Math.floor(body2.clientHeight * 0.97) - 4, kids = [...m.children];
    const out = []; let cur = [], used = 0;
    blocks.forEach((b, i) => {
      const h = kids[i] ? kids[i].offsetHeight : 14;
      if (used + h > (out.length === 0 ? aFirst : aRest) && cur.length) {
        // never leave a heading alone at the bottom of a page
        const carry = []; while (cur.length && blocks[cur[cur.length - 1]].kind === "heading") carry.unshift(cur.pop());
        out.push(cur); cur = [...carry]; used = carry.reduce((s, j) => s + (kids[j]?.offsetHeight || 14), 0);
      }
      cur.push(i); used += h;
    });
    if (cur.length) out.push(cur);
    if (out.length > MAX_PAGES && si < SCALES.length - 1) { setSi(si + 1); return; }
    setPages(out);
  }, [key, tick, footerH, si]);

  useLayoutEffect(() => { // fonts arrive late: lay out again once they are in
    let on = true; if (document.fonts?.ready) document.fonts.ready.then(() => on && setTick(t => t + 1));
    return () => { on = false; };
  }, []);

  const total = pages ? pages.length : 1;
  const measurer = createPortal(
    <div className="tc-measure" style={{ position: "fixed", left: -20000, top: 0, width: TC_W, visibility: "hidden", pointerEvents: "none" }}>
      <div ref={mRef} style={{ width: TC_W - 44, textRendering: "geometricPrecision", fontKerning: "none", fontFamily: "'Inter', sans-serif" }}>{blocks.map((b, i) => <div key={i}><TermsBlock b={b} /></div>)}</div>
      <Page header={header} headerH={headerH} footer={footer(88, 88)} footerH={footerH} bodyRef={bodyRef} last />
      <Page footer={footer(88, 88)} footerH={footerH} bodyRef={bodyRef2} last />
    </div>, document.body);
  return (
    <Scale.Provider value={scale}>
      {measurer}
      {(pages || [blocks.map((_, i) => i)]).map((idx, pi) => (
        <Page key={pi} header={pi === 0 ? header : null} headerH={headerH} footer={footer(pi + 1, total)} footerH={footerH} last={pi === total - 1}>
          {idx.map(i => <TermsBlock key={i} b={blocks[i]} />)}
        </Page>
      ))}
    </Scale.Provider>
  );
}
