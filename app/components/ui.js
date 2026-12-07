"use client";
import Link from "next/link";
import { createPortal } from "react-dom";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { colr, rd, api, fmtDur } from "./data";
import { parseTranscript, lineHasQuote } from "../../lib/transcript";
import { weakParams, ownerOf, notScored, bodN } from "../../lib/defaults";
import { openAuditMail, openDraftMail, emailFor, WHO } from "../../lib/mailto";

export const Logo = () => (
  <svg width="38" height="38" viewBox="0 0 38 38"><rect width="38" height="38" rx="10" style={{ fill: "var(--accent)" }} /><g fill="#fff"><rect x="7" y="16" width="3.6" height="6" rx="1.8" /><rect x="13" y="11" width="3.6" height="16" rx="1.8" /><rect x="19" y="7" width="3.6" height="24" rx="1.8" /><rect x="25" y="13" width="3.6" height="12" rx="1.8" /><rect x="31" y="17" width="3.6" height="4" rx="1.8" /></g></svg>
);

const THEMES = [["light", "Light", "#f3f4f7", "#5b3fd6"], ["neon", "Purple Neon", "linear-gradient(135deg,#00e5ff,#ff4fd8,#ffd23f)", "#ff4fd8"], ["rainbow", "Rainbow Dark", "linear-gradient(135deg,#ff4d4d,#ffd400,#2ee6a6)", "#b78c00"], ["candy", "Candy Pop", "linear-gradient(135deg,#ff3d9a,#ffb300,#00b8d9)", "#ff3d9a"], ["tropical", "Tropical", "linear-gradient(135deg,#00b894,#ff7a18,#ff3d71)", "#00b894"]];
export function ThemePicker() {
  const [open, setOpen] = useState(false), [t, setT] = useState("light"), [acc, setAcc] = useState("");
  useEffect(() => { setT(document.documentElement.dataset.theme || "light"); try { setAcc(localStorage.getItem("caa") || ""); } catch {} }, []);
  useEffect(() => {
    if (!open) return;
    const h = (e) => { if (!(e.target.closest && e.target.closest(".thmw"))) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  const pick = (x) => { document.documentElement.dataset.theme = x; try { localStorage.setItem("cat", x); } catch {} setT(x); };
  const setAccent = (c) => { document.documentElement.style.setProperty("--accent", c); try { localStorage.setItem("caa", c); } catch {} setAcc(c); };
  const clearAccent = () => { document.documentElement.style.removeProperty("--accent"); try { localStorage.removeItem("caa"); } catch {} setAcc(""); };
  return (
    <div className="thmw noprint">
      <button className="thb" onClick={() => setOpen(!open)} aria-haspopup="true" aria-expanded={open}><svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" style={{ marginRight: 7, verticalAlign: "-2px" }}><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M8 1.8a6.2 6.2 0 0 1 0 12.4z" fill="currentColor" /></svg>Theme</button>
      {open && (
        <div className="thp" role="dialog" aria-label="Theme">
          <div className="thg">{THEMES.map(([k, n, bg, ac]) => <button key={k} className={"thi" + (t === k ? " on" : "")} onClick={() => pick(k)}><span className="thsw" style={{ background: bg, borderColor: ac }}><i style={{ background: ac }} /></span>{n}</button>)}</div>
          <div className="row" style={{ marginTop: 10, marginBottom: 0 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700 }}>Accent color<input type="color" value={acc || "#0b7a5b"} onChange={(e) => setAccent(e.target.value)} style={{ width: 40, height: 28, padding: 0, border: 0, background: "none" }} /></label>
            {acc && <button className="g" style={{ padding: "4px 10px", fontSize: 12 }} onClick={clearAccent}>Reset</button>}
          </div>
        </div>)}
    </div>
  );
}

export function Lock({ onUnlock, wrong, title }) {
  const [p, setP] = useState("");
  return (
    <div className="lock">
      <div className="lb"><Logo />Sales Call Audit</div>
      <h3 style={{ marginTop: 0 }}>{title}</h3>
      <p className="muted" style={{ marginTop: 0 }}>Enter the password to continue.</p>
      <input type="password" autoFocus style={{ width: "100%" }} placeholder="Password" value={p} onChange={(e) => setP(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && p) onUnlock(p); }} />
      {wrong && <p style={{ color: "var(--bad)", fontSize: 13, margin: "8px 0 0" }}>Wrong password for this page. Try again.</p>}
      <div style={{ marginTop: 12 }}><button disabled={!p} onClick={() => onUnlock(p)}>Open</button></div>
    </div>
  );
}

export function Setup({ error }) {
  return (
    <div className="lock" style={{ maxWidth: 520 }}>
      <div className="lb"><Logo />Sales Call Audit</div>
      <h3 style={{ marginTop: 0 }}>{error ? "Could not load" : "Database is not connected"}</h3>
      {error ? <p>{error}</p> : <p>Connect <b>Upstash Redis</b> in Vercel so everyone shares the same data: Vercel &gt; Storage &gt; Create Database &gt; Upstash (Redis) &gt; connect to this project, then Redeploy.</p>}
    </div>
  );
}

export function Modal({ onClose, children }) {
  return <div className="mod noprint" onClick={onClose}><div className="mbox" onClick={(e) => e.stopPropagation()}><div className="xb"><button className="g" onClick={onClose}>Close ✕</button></div>{children}</div></div>;
}

export function Ring({ p }) {
  const R = 44, C = 2 * Math.PI * R, v = Math.max(0, Math.min(100, p));
  return (
    <div className="ring">
      <svg width="104" height="104" viewBox="0 0 104 104"><circle cx="52" cy="52" r={R} fill="none" stroke="rgba(150,165,190,.28)" strokeWidth="9" /><circle cx="52" cy="52" r={R} fill="none" stroke={colr(v)} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(C * v) / 100} ${C}`} /></svg>
      <b>{v}%</b>
    </div>
  );
}

const PAL = ["#3346c8", "#14825f", "#c9890f", "#c2476b", "#6b7a90", "#8c5cc9", "#1c8f8a", "#a35c2e"];
// known labels keep a meaningful colour (good = green, bad = red, neutral = grey)
const LC = { "Interested": "#14825f", "Follow-up": "#3346c8", "Not Interested": "#c73a2e", "Not Connected": "#8a94a6", "Improved": "#14825f", "Declined": "#c73a2e", "No change": "#8a94a6", "First audit": "#8a94a6", "Done": "#14825f", "Pending": "#c9890f", "Trainer": "#3346c8", "Team Leader": "#c9890f", "New Lead": "#3346c8", "Work to Non Work": "#1c8f8a", "No Strategy": "#8a94a6" };
const dcol = (label, i) => LC[label] || PAL[i % PAL.length];
export function Combo({ data }) {
  if (!data.length) return <div className="empty">No data</div>;
  const W = 440, H = 230, T = 26, B = 34, X = 14, n = data.length, sw = (W - 2 * X) / n, bw = Math.min(54, sw * 0.58);
  const mx = Math.max(...data.map((d) => d.n)) || 1, vs = data.map((d) => d.avg);
  const lo = Math.max(0, Math.floor((Math.min(...vs) - 10) / 5) * 5), hi = Math.min(100, Math.ceil((Math.max(...vs) + 4) / 5) * 5);
  const cx = (i) => X + (i + 0.5) * sw, by = (v) => H - B - (v / mx) * (H - B - T - 46), ly = (v) => H - B - ((v - lo) / (hi - lo || 1)) * (H - B - T - 10);
  let d = "";
  data.forEach((p, i) => { const x = cx(i), y = ly(p.avg); if (!i) d = `M${x},${y}`; else { const m = (cx(i - 1) + x) / 2; d += ` C${m},${ly(data[i - 1].avg)} ${m},${y} ${x},${y}`; } });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img" aria-label="Audits and average score">
      <line x1={X} x2={W - X} y1={H - B} y2={H - B} style={{ stroke: "var(--line)" }} />
      {data.map((p, i) => { const h = H - B - by(p.n), inside = h >= 22; return (
        <g key={i}>
          <rect x={cx(i) - bw / 2} y={by(p.n)} width={bw} height={h} rx="3" style={{ fill: "var(--accent)", opacity: 0.88 }} />
          <text x={cx(i)} y={inside ? H - B - 7 : by(p.n) - 5} textAnchor="middle" fontSize="12" fontWeight="600" style={{ fill: inside ? "#fff" : "var(--text)" }}>{p.n}</text>
          <text className="ct2" x={cx(i)} y={H - 13} textAnchor="middle" fontSize="11.5">{p.label.length > 13 ? p.label.slice(0, 12) + "…" : p.label}</text>
        </g>); })}
      {n > 1 && <path d={d} fill="none" stroke="#c9890f" strokeWidth="2.2" />}
      {data.map((p, i) => <g key={"l" + i}><circle cx={cx(i)} cy={ly(p.avg)} r="3.6" fill="#c9890f" stroke="var(--card)" strokeWidth="1.5" /><text className="ct halo" x={cx(i)} y={ly(p.avg) - 9} textAnchor="middle" fontSize="11.5" fontWeight="600" strokeWidth="3" paintOrder="stroke">{Math.round(p.avg)}%</text></g>)}
    </svg>
  );
}
export function Donut({ data }) {
  const tot = data.reduce((x, d) => x + d.n, 0);
  if (!tot) return <div className="empty">No data</div>;
  const dd = [...data].sort((a, b) => b.n - a.n), r = 46, C = 2 * Math.PI * r; let off = 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
      <div style={{ position: "relative", width: 132, height: 132, flex: "none" }}>
        <svg width="132" height="132" viewBox="0 0 132 132" style={{ transform: "rotate(-90deg)" }}>
          {dd.map((d, i) => { const len = (d.n / tot) * C, el = <circle key={d.label} cx="66" cy="66" r={r} fill="none" stroke={dcol(d.label, i)} strokeWidth="20" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} />; off += len; return el; })}
        </svg>
        <b style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 600 }}>{tot}</b>
      </div>
      <div style={{ fontSize: 13, flex: 1, minWidth: 130 }}>
        {dd.map((d, i) => <div key={d.label} style={{ margin: "4px 0", display: "flex", alignItems: "center", gap: 8 }}><span style={{ width: 10, height: 10, borderRadius: 9, background: dcol(d.label, i), flex: "none" }} /><span style={{ fontWeight: 500 }}>{d.label}</span><span className="muted" style={{ marginLeft: "auto" }}>{d.n} ({rd((d.n / tot) * 100)}%)</span></div>)}
      </div>
    </div>
  );
}
// share of calls as one bar (instead of a pie): the length of each part is its share
export function MixBar({ data }) {
  const tot = data.reduce((x, d) => x + d.n, 0);
  if (!tot) return <div className="empty">No data</div>;
  const dd = [...data].sort((a, b) => b.n - a.n);
  return (
    <div>
      <div className="mixbar" role="img" aria-label="Share of calls">{dd.map((d, i) => <i key={d.label} style={{ flex: d.n, background: dcol(d.label, i) }} title={`${d.label}: ${d.n}`} />)}</div>
      <ul className="mixkey">{dd.map((d, i) => <li key={d.label}><span style={{ background: dcol(d.label, i) }} />{d.label}<b>{d.n}</b><em>{Math.round((d.n / tot) * 100)}%</em></li>)}</ul>
    </div>
  );
}

export function HBars({ data, onPick }) {
  if (!data.length) return <div className="empty">No data</div>;
  return <div style={{ maxHeight: 330, overflow: "auto", paddingRight: 6 }}>{data.map((d) => <div key={d.label} className={"hb" + (onPick ? " click" : "")} onClick={onPick ? () => onPick(d) : undefined}><label title={d.label}>{d.label}</label><i><s style={{ width: `${d.v}%` }} /></i><b>{d.v}%</b></div>)}</div>;
}

export function MultiDrop({ title, opts, sel, onChange }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const shown = q ? opts.filter((o) => o.toLowerCase().includes(q.toLowerCase())) : opts;
  const toggle = (o) => onChange(sel.includes(o) ? sel.filter((x) => x !== o) : [...sel, o]);
  const lbl = sel.length === 0 ? "All" : sel.length <= 2 ? sel.join(", ") : sel.length + " selected";
  return (
    <div ref={ref} className="mdrop">
      <span className="mdt">{title}</span>
      <button type="button" className="mdbtn" onClick={() => { setOpen(!open); setQ(""); }} aria-expanded={open} aria-haspopup="listbox">
        <span className="mdlbl">{lbl}</span><span className="mdcar">▾</span>
      </button>
      {open && (
        <div className="mlist">
          {opts.length > 8 && <input autoFocus placeholder={`Search ${title.toLowerCase()}...`} value={q} onChange={(e) => setQ(e.target.value)} />}
          <div className="mopts" role="listbox" aria-multiselectable="true">
            <label className="mopt"><input type="checkbox" checked={sel.length === 0} onChange={() => onChange([])} /> <span>All</span></label>
            {shown.map((o) => (
              <label key={o} className="mopt"><input type="checkbox" checked={sel.includes(o)} onChange={() => toggle(o)} /> <span>{o}</span></label>
            ))}
            {!shown.length && <span className="mnone">No matches</span>}
          </div>
          {sel.length > 0 && <button type="button" className="g mclear" onClick={() => onChange([])}>Clear ({sel.length})</button>}
        </div>
      )}
    </div>
  );
}

export function Slicer({ title, opts, sel, onChange }) {
  const [q, setQ] = useState("");
  const shown = q ? opts.filter((o) => o.toLowerCase().includes(q.toLowerCase())) : opts;
  const toggle = (o) => onChange(sel.includes(o) ? sel.filter((x) => x !== o) : [...sel, o]);
  return (
    <div className="sl">
      <h5>{title} <em>{sel.length ? `${sel.length} selected` : "All"}</em>{sel.length > 0 && <button className="g" style={{ marginLeft: "auto", padding: "2px 8px", fontSize: 11 }} onClick={() => onChange([])}>Clear</button>}</h5>
      {opts.length > 10 && <input placeholder={`Search ${title.toLowerCase()}...`} value={q} onChange={(e) => setQ(e.target.value)} />}
      <div className="bx">
        <button className={sel.length ? "" : "on"} onClick={() => onChange([])}>All</button>
        {shown.map((o) => <button key={o} className={sel.includes(o) ? "on" : ""} onClick={() => toggle(o)}>{o}</button>)}
        {!opts.length && <span style={{ color: "#9fb0c8", fontSize: 12 }}>No options yet</span>}
      </div>
    </div>
  );
}

const Unv = ({ v }) => (v === false ? <span className="tag warn1" style={{ marginLeft: 6, fontSize: 11 }}>quote not found in script</span> : null);
// when the recording is open in this tab, a time tag plays the call from that moment
const SeekCtx = createContext(null);
const mkSeek = (ref, playing) => {
  const A = () => ref.current;
  const f = (t, end) => {
    const a = A(); if (!a) return;
    if (a._from === t) {
      // playing this chip: pause where it is
      if (!a.paused) { a.pause(); return; }
      // paused inside this chip's window: resume from the same spot
      if (a.currentTime > t && (end == null || a.currentTime < end)) { a._stopAt = end || null; const p = a.play(); if (p && p.catch) p.catch(() => {}); return; }
    }
    a._from = t; a._stopAt = end || null; a.currentTime = t; const p = a.play(); if (p && p.catch) p.catch(() => {});
  };
  f.stop = () => { const a = A(); if (a) { a._stopAt = null; a.pause(); } };
  // jump inside the current chip's window without restarting (scrub forward/back)
  f.nudge = (to) => { const a = A(); if (!a) return; a.currentTime = Math.max(0, to); };
  f.playing = !!playing;
  f.from = A() && A()._from != null ? A()._from : null;
  f.cur = A() ? A().currentTime : 0;
  return f;
};
// the audio stops by itself at the end of a played script line
const stopAtEnd = (e) => { const a = e.target; if (a._stopAt && a.currentTime >= a._stopAt) { a._stopAt = null; a.pause(); } };
const StopBtn = () => null;

const toSec = (v) => { const m = String(v || "").match(/(\d+):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const At = ({ v }) => {
  const seek = useContext(SeekCtx), t = toSec(v);
  if (!v) return null;
  if (!(seek && t != null)) return <span className="tag own" style={{ marginLeft: 6, fontSize: 11 }}>{v}</span>;
  const W = 20, act = seek.from === t, on = act && seek.playing;
  const pct = act ? Math.max(0, Math.min(100, ((seek.cur - t) / W) * 100)) : 0;
  const scrub = (e) => {
    const rc = e.currentTarget.getBoundingClientRect();
    if (rc.width) seek.nudge(t + Math.max(0, Math.min(1, (e.clientX - rc.left) / rc.width)) * W);
  };
  return (
    <span className={"mini" + (act ? " on" : "")} onClick={(e) => { e.stopPropagation(); seek(t, t + W); }} title={on ? "Pause (line ko dabao ya ghumao aage/peeche ke liye)" : act ? "Resume wahi se jahan roka tha (line ko dabao ya ghumao aage/peeche)" : "Play this moment"}>
      <span className="mb">{on ? "⏸" : "▶"}</span>
      {act && <span className="mw"
        onPointerDown={(e) => { e.stopPropagation(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {} scrub(e); }}
        onPointerMove={(e) => { if (e.buttons) { e.stopPropagation(); scrub(e); } }}
        onClick={(e) => e.stopPropagation()}><i style={{ width: pct + "%" }} /></span>}
      <span className="mt">{act ? mmss(Math.max(t, Math.min(t + W, seek.cur))) + " / " + mmss(t + W) : v}</span>
    </span>
  );
};

const mmss = (t) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

function ScriptBox({ r, text, loading }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [r.ts]);
  const seek = useContext(SeekCtx);
  const lines = parseTranscript(text);
  const quotes = [...(r.mistakes || []), ...(r.aiMistakes || []), ...(r.flags || [])].map((m) => m.quote).filter(Boolean);
  const dl = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" })); a.download = `call-script-${(r.rep || "call").replace(/\s+/g, "-")}-${r.ts}.txt`; a.click(); };
  return (
    <div className="c"><H3>Call script</H3>
      {!open && <button className="g" onClick={() => setOpen(true)}>Show call script</button>}
      {open && !text && <span className="muted">{loading ? "Loading the script..." : "The script is not available for this call."}</span>}
      {open && text && (
        <div>
          <div className="row"><button className="g" onClick={() => navigator.clipboard && navigator.clipboard.writeText(text)}>Copy script</button><button className="g" onClick={dl}>Download (.txt)</button><span className="muted" style={{ fontSize: 13 }}>Lines with a mistake are marked in red.</span></div>
          <div className="scr">
            {lines.length ? lines.map((l, i) => <div key={i} className={"ln" + (lineHasQuote(l.text, quotes) ? " hit" : "") + (seek ? " pl" : "") + (seek && seek.playing && seek.from === l.t ? " now" : "")} title={seek ? "Play this line (click again to stop)" : undefined} onClick={seek ? () => seek(l.t, lines[i + 1] ? lines[i + 1].t : null) : undefined}>{seek && seek.playing && seek.from === l.t ? <span className="atstop" onClick={(e) => { e.stopPropagation(); seek.stop(); }}>⏹ Stop</span> : <span className="tm">{seek ? "▶ " : ""}{mmss(l.t)}</span>}<span className={"who" + (l.who === "Agent" ? " ag" : "")}>{l.who}</span><span>{l.text}</span></div>) : <div style={{ whiteSpace: "pre-wrap" }}>{text}</div>}
          </div>
        </div>)}
    </div>
  );
}

// The call as two lanes over time, with the player built in: play, speed, a moving playhead, and a click on the lanes jumps there.
function CallTimeline({ r, text, audio, title, sub }) {
  const seek = useContext(SeekCtx);
import Link from "next/link";
import { createPortal } from "react-dom";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { colr, rd, api, fmtDur } from "./data";
import { parseTranscript, lineHasQuote } from "../../lib/transcript";
import { weakParams, ownerOf, notScored, bodN } from "../../lib/defaults";
import { openAuditMail, openDraftMail, emailFor, WHO } from "../../lib/mailto";

export const Logo = () => (
  <svg width="38" height="38" viewBox="0 0 38 38"><rect width="38" height="38" rx="10" style={{ fill: "var(--accent)" }} /><g fill="#fff"><rect x="7" y="16" width="3.6" height="6" rx="1.8" /><rect x="13" y="11" width="3.6" height="16" rx="1.8" /><rect x="19" y="7" width="3.6" height="24" rx="1.8" /><rect x="25" y="13" width="3.6" height="12" rx="1.8" /><rect x="31" y="17" width="3.6" height="4" rx="1.8" /></g></svg>
);

const THEMES = [["light", "Light", "#f3f4f7", "#5b3fd6"], ["neon", "Purple Neon", "linear-gradient(135deg,#00e5ff,#ff4fd8,#ffd23f)", "#ff4fd8"], ["rainbow", "Rainbow Dark", "linear-gradient(135deg,#ff4d4d,#ffd400,#2ee6a6)", "#b78c00"], ["candy", "Candy Pop", "linear-gradient(135deg,#ff3d9a,#ffb300,#00b8d9)", "#ff3d9a"], ["tropical", "Tropical", "linear-gradient(135deg,#00b894,#ff7a18,#ff3d71)", "#00b894"]];
export function ThemePicker() {
  const [open, setOpen] = useState(false), [t, setT] = useState("light"), [acc, setAcc] = useState("");
  useEffect(() => { setT(document.documentElement.dataset.theme || "light"); try { setAcc(localStorage.getItem("caa") || ""); } catch {} }, []);
  useEffect(() => {
    if (!open) return;
    const h = (e) => { if (!(e.target.closest && e.target.closest(".thmw"))) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  const pick = (x) => { document.documentElement.dataset.theme = x; try { localStorage.setItem("cat", x); } catch {} setT(x); };
  const setAccent = (c) => { document.documentElement.style.setProperty("--accent", c); try { localStorage.setItem("caa", c); } catch {} setAcc(c); };
  const clearAccent = () => { document.documentElement.style.removeProperty("--accent"); try { localStorage.removeItem("caa"); } catch {} setAcc(""); };
  return (
    <div className="thmw noprint">
      <button className="thb" onClick={() => setOpen(!open)} aria-haspopup="true" aria-expanded={open}><svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" style={{ marginRight: 7, verticalAlign: "-2px" }}><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M8 1.8a6.2 6.2 0 0 1 0 12.4z" fill="currentColor" /></svg>Theme</button>
      {open && (
        <div className="thp" role="dialog" aria-label="Theme">
          <div className="thg">{THEMES.map(([k, n, bg, ac]) => <button key={k} className={"thi" + (t === k ? " on" : "")} onClick={() => pick(k)}><span className="thsw" style={{ background: bg, borderColor: ac }}><i style={{ background: ac }} /></span>{n}</button>)}</div>
          <div className="row" style={{ marginTop: 10, marginBottom: 0 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700 }}>Accent color<input type="color" value={acc || "#0b7a5b"} onChange={(e) => setAccent(e.target.value)} style={{ width: 40, height: 28, padding: 0, border: 0, background: "none" }} /></label>
            {acc && <button className="g" style={{ padding: "4px 10px", fontSize: 12 }} onClick={clearAccent}>Reset</button>}
          </div>
        </div>)}
    </div>
  );
}

export function Lock({ onUnlock, wrong, title }) {
  const [p, setP] = useState("");
  return (
    <div className="lock">
      <div className="lb"><Logo />Sales Call Audit</div>
      <h3 style={{ marginTop: 0 }}>{title}</h3>
      <p className="muted" style={{ marginTop: 0 }}>Enter the password to continue.</p>
      <input type="password" autoFocus style={{ width: "100%" }} placeholder="Password" value={p} onChange={(e) => setP(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && p) onUnlock(p); }} />
      {wrong && <p style={{ color: "var(--bad)", fontSize: 13, margin: "8px 0 0" }}>Wrong password for this page. Try again.</p>}
      <div style={{ marginTop: 12 }}><button disabled={!p} onClick={() => onUnlock(p)}>Open</button></div>
    </div>
  );
}

export function Setup({ error }) {
  return (
    <div className="lock" style={{ maxWidth: 520 }}>
      <div className="lb"><Logo />Sales Call Audit</div>
      <h3 style={{ marginTop: 0 }}>{error ? "Could not load" : "Database is not connected"}</h3>
      {error ? <p>{error}</p> : <p>Connect <b>Upstash Redis</b> in Vercel so everyone shares the same data: Vercel &gt; Storage &gt; Create Database &gt; Upstash (Redis) &gt; connect to this project, then Redeploy.</p>}
    </div>
  );
}

export function Modal({ onClose, children }) {
  return <div className="mod noprint" onClick={onClose}><div className="mbox" onClick={(e) => e.stopPropagation()}><div className="xb"><button className="g" onClick={onClose}>Close ✕</button></div>{children}</div></div>;
}

export function Ring({ p }) {
  const R = 44, C = 2 * Math.PI * R, v = Math.max(0, Math.min(100, p));
  return (
    <div className="ring">
      <svg width="104" height="104" viewBox="0 0 104 104"><circle cx="52" cy="52" r={R} fill="none" stroke="rgba(150,165,190,.28)" strokeWidth="9" /><circle cx="52" cy="52" r={R} fill="none" stroke={colr(v)} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(C * v) / 100} ${C}`} /></svg>
      <b>{v}%</b>
    </div>
  );
}

const PAL = ["#3346c8", "#14825f", "#c9890f", "#c2476b", "#6b7a90", "#8c5cc9", "#1c8f8a", "#a35c2e"];
// known labels keep a meaningful colour (good = green, bad = red, neutral = grey)
const LC = { "Interested": "#14825f", "Follow-up": "#3346c8", "Not Interested": "#c73a2e", "Not Connected": "#8a94a6", "Improved": "#14825f", "Declined": "#c73a2e", "No change": "#8a94a6", "First audit": "#8a94a6", "Done": "#14825f", "Pending": "#c9890f", "Trainer": "#3346c8", "Team Leader": "#c9890f", "New Lead": "#3346c8", "Work to Non Work": "#1c8f8a", "No Strategy": "#8a94a6" };
const dcol = (label, i) => LC[label] || PAL[i % PAL.length];
export function Combo({ data }) {
  if (!data.length) return <div className="empty">No data</div>;
  const W = 440, H = 230, T = 26, B = 46, X = 14, n = data.length, sw = (W - 2 * X) / n, bw = Math.min(54, sw * 0.58);
  const mx = Math.max(...data.map((d) => d.n)) || 1, vs = data.map((d) => d.avg);
  const lo = Math.max(0, Math.floor((Math.min(...vs) - 10) / 5) * 5), hi = Math.min(100, Math.ceil((Math.max(...vs) + 4) / 5) * 5);
  const cx = (i) => X + (i + 0.5) * sw, by = (v) => H - B - (v / mx) * (H - B - T - 46), ly = (v) => H - B - ((v - lo) / (hi - lo || 1)) * (H - B - T - 10);
  let d = "";
  data.forEach((p, i) => { const x = cx(i), y = ly(p.avg); if (!i) d = `M${x},${y}`; else { const m = (cx(i - 1) + x) / 2; d += ` C${m},${ly(data[i - 1].avg)} ${m},${y} ${x},${y}`; } });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto" }} role="img" aria-label="Audits and average score">
      <line x1={X} x2={W - X} y1={H - B} y2={H - B} style={{ stroke: "var(--line)" }} />
      {data.map((p, i) => { const h = H - B - by(p.n), inside = h >= 22, dl = i > 0 ? Math.round(p.avg - data[i - 1].avg) : null; return (
        <g key={i}>
          <rect x={cx(i) - bw / 2} y={by(p.n)} width={bw} height={h} rx="3" style={{ fill: "var(--accent)", opacity: 0.88 }} />
          <text x={cx(i)} y={inside ? H - B - 7 : by(p.n) - 5} textAnchor="middle" fontSize="12" fontWeight="600" style={{ fill: inside ? "#fff" : "var(--text)" }}>{p.n}</text>
          <text className="ct2" x={cx(i)} y={H - 22} textAnchor="middle" fontSize="11.5">{p.label.length > 13 ? p.label.slice(0, 12) + "…" : p.label}</text>
          {dl != null && <text x={cx(i)} y={H - 7} textAnchor="middle" fontSize="10.5" fontWeight="700" style={{ fill: dl >= 0 ? "#14825f" : "#c73a2e" }}>{dl >= 0 ? "▲" : "▼"} {Math.abs(dl)}</text>}
        </g>); })}
      {n > 1 && <path d={d} fill="none" stroke="#c9890f" strokeWidth="2.2" />}
      {data.map((p, i) => <g key={"l" + i}><circle cx={cx(i)} cy={ly(p.avg)} r="3.6" fill="#c9890f" stroke="var(--card)" strokeWidth="1.5" /><text className="ct halo" x={cx(i)} y={ly(p.avg) - 9} textAnchor="middle" fontSize="11.5" fontWeight="600" strokeWidth="3" paintOrder="stroke">{Math.round(p.avg)}%</text></g>)}
    </svg>
  );
}
export function Donut({ data }) {
  const tot = data.reduce((x, d) => x + d.n, 0);
  if (!tot) return <div className="empty">No data</div>;
  const dd = [...data].sort((a, b) => b.n - a.n), r = 46, C = 2 * Math.PI * r; let off = 0;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
      <div style={{ position: "relative", width: 132, height: 132, flex: "none" }}>
        <svg width="132" height="132" viewBox="0 0 132 132" style={{ transform: "rotate(-90deg)" }}>
          {dd.map((d, i) => { const len = (d.n / tot) * C, el = <circle key={d.label} cx="66" cy="66" r={r} fill="none" stroke={dcol(d.label, i)} strokeWidth="20" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} />; off += len; return el; })}
        </svg>
        <b style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 600 }}>{tot}</b>
      </div>
      <div style={{ fontSize: 13, flex: 1, minWidth: 130 }}>
        {dd.map((d, i) => <div key={d.label} style={{ margin: "4px 0", display: "flex", alignItems: "center", gap: 8 }}><span style={{ width: 10, height: 10, borderRadius: 9, background: dcol(d.label, i), flex: "none" }} /><span style={{ fontWeight: 500 }}>{d.label}</span><span className="muted" style={{ marginLeft: "auto" }}>{d.n} ({rd((d.n / tot) * 100)}%)</span></div>)}
      </div>
    </div>
  );
}
// share of calls as one bar (instead of a pie): the length of each part is its share
export function MixBar({ data }) {
  const tot = data.reduce((x, d) => x + d.n, 0);
  if (!tot) return <div className="empty">No data</div>;
  const dd = [...data].sort((a, b) => b.n - a.n);
  return (
    <div>
      <div className="mixbar" role="img" aria-label="Share of calls">{dd.map((d, i) => <i key={d.label} style={{ flex: d.n, background: dcol(d.label, i) }} title={`${d.label}: ${d.n}`} />)}</div>
      <ul className="mixkey">{dd.map((d, i) => <li key={d.label}><span style={{ background: dcol(d.label, i) }} />{d.label}<b>{d.n}</b><em>{Math.round((d.n / tot) * 100)}%</em></li>)}</ul>
    </div>
  );
}

export function HBars({ data, onPick }) {
  if (!data.length) return <div className="empty">No data</div>;
  return <div style={{ maxHeight: 330, overflow: "auto", paddingRight: 6 }}>{data.map((d) => <div key={d.label} className={"hb" + (onPick ? " click" : "")} onClick={onPick ? () => onPick(d) : undefined}><label title={d.label}>{d.label}</label><i><s style={{ width: `${d.v}%` }} /></i><b>{d.v}%</b></div>)}</div>;
}

export function MultiDrop({ title, opts, sel, onChange }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const shown = q ? opts.filter((o) => o.toLowerCase().includes(q.toLowerCase())) : opts;
  const toggle = (o) => onChange(sel.includes(o) ? sel.filter((x) => x !== o) : [...sel, o]);
  const lbl = sel.length === 0 ? "All" : sel.length <= 2 ? sel.join(", ") : sel.length + " selected";
  return (
    <div ref={ref} className="mdrop">
      <span className="mdt">{title}</span>
      <button type="button" className="mdbtn" onClick={() => { setOpen(!open); setQ(""); }} aria-expanded={open} aria-haspopup="listbox">
        <span className="mdlbl">{lbl}</span><span className="mdcar">▾</span>
      </button>
      {open && (
        <div className="mlist">
          {opts.length > 8 && <input autoFocus placeholder={`Search ${title.toLowerCase()}...`} value={q} onChange={(e) => setQ(e.target.value)} />}
          <div className="mopts" role="listbox" aria-multiselectable="true">
            <label className="mopt"><input type="checkbox" checked={sel.length === 0} onChange={() => onChange([])} /> <span>All</span></label>
            {shown.map((o) => (
              <label key={o} className="mopt"><input type="checkbox" checked={sel.includes(o)} onChange={() => toggle(o)} /> <span>{o}</span></label>
            ))}
            {!shown.length && <span className="mnone">No matches</span>}
          </div>
          {sel.length > 0 && <button type="button" className="g mclear" onClick={() => onChange([])}>Clear ({sel.length})</button>}
        </div>
      )}
    </div>
  );
}

export function Slicer({ title, opts, sel, onChange }) {
  const [q, setQ] = useState("");
  const shown = q ? opts.filter((o) => o.toLowerCase().includes(q.toLowerCase())) : opts;
  const toggle = (o) => onChange(sel.includes(o) ? sel.filter((x) => x !== o) : [...sel, o]);
  return (
    <div className="sl">
      <h5>{title} <em>{sel.length ? `${sel.length} selected` : "All"}</em>{sel.length > 0 && <button className="g" style={{ marginLeft: "auto", padding: "2px 8px", fontSize: 11 }} onClick={() => onChange([])}>Clear</button>}</h5>
      {opts.length > 10 && <input placeholder={`Search ${title.toLowerCase()}...`} value={q} onChange={(e) => setQ(e.target.value)} />}
      <div className="bx">
        <button className={sel.length ? "" : "on"} onClick={() => onChange([])}>All</button>
        {shown.map((o) => <button key={o} className={sel.includes(o) ? "on" : ""} onClick={() => toggle(o)}>{o}</button>)}
        {!opts.length && <span style={{ color: "#9fb0c8", fontSize: 12 }}>No options yet</span>}
      </div>
    </div>
  );
}

const Unv = ({ v }) => (v === false ? <span className="tag warn1" style={{ marginLeft: 6, fontSize: 11 }}>quote not found in script</span> : null);
// when the recording is open in this tab, a time tag plays the call from that moment
const SeekCtx = createContext(null);
const mkSeek = (ref, playing) => {
  const A = () => ref.current;
  const f = (t, end) => {
    const a = A(); if (!a) return;
    if (a._from === t) {
      // playing this chip: pause where it is
      if (!a.paused) { a.pause(); return; }
      // paused inside this chip's window: resume from the same spot
      if (a.currentTime > t && (end == null || a.currentTime < end)) { a._stopAt = end || null; const p = a.play(); if (p && p.catch) p.catch(() => {}); return; }
    }
    a._from = t; a._stopAt = end || null; a.currentTime = t; const p = a.play(); if (p && p.catch) p.catch(() => {});
  };
  f.stop = () => { const a = A(); if (a) { a._stopAt = null; a.pause(); } };
  // jump inside the current chip's window without restarting (scrub forward/back)
  f.nudge = (to) => { const a = A(); if (!a) return; a.currentTime = Math.max(0, to); };
  f.playing = !!playing;
  f.from = A() && A()._from != null ? A()._from : null;
  f.cur = A() ? A().currentTime : 0;
  return f;
};
// the audio stops by itself at the end of a played script line
const stopAtEnd = (e) => { const a = e.target; if (a._stopAt && a.currentTime >= a._stopAt) { a._stopAt = null; a.pause(); } };
const StopBtn = () => null;

const toSec = (v) => { const m = String(v || "").match(/(\d+):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const At = ({ v }) => {
  const seek = useContext(SeekCtx), t = toSec(v);
  if (!v) return null;
  if (!(seek && t != null)) return <span className="tag own" style={{ marginLeft: 6, fontSize: 11 }}>{v}</span>;
  const W = 20, act = seek.from === t, on = act && seek.playing;
  const pct = act ? Math.max(0, Math.min(100, ((seek.cur - t) / W) * 100)) : 0;
  const scrub = (e) => {
    const rc = e.currentTarget.getBoundingClientRect();
    if (rc.width) seek.nudge(t + Math.max(0, Math.min(1, (e.clientX - rc.left) / rc.width)) * W);
  };
  return (
    <span className={"mini" + (act ? " on" : "")} onClick={(e) => { e.stopPropagation(); seek(t, t + W); }} title={on ? "Pause (line ko dabao ya ghumao aage/peeche ke liye)" : act ? "Resume wahi se jahan roka tha (line ko dabao ya ghumao aage/peeche)" : "Play this moment"}>
      <span className="mb">{on ? "⏸" : "▶"}</span>
      {act && <span className="mw"
        onPointerDown={(e) => { e.stopPropagation(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {} scrub(e); }}
        onPointerMove={(e) => { if (e.buttons) { e.stopPropagation(); scrub(e); } }}
        onClick={(e) => e.stopPropagation()}><i style={{ width: pct + "%" }} /></span>}
      <span className="mt">{act ? mmss(Math.max(t, Math.min(t + W, seek.cur))) + " / " + mmss(t + W) : v}</span>
    </span>
  );
};

const mmss = (t) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

function ScriptBox({ r, text, loading }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [r.ts]);
  const seek = useContext(SeekCtx);
  const lines = parseTranscript(text);
  const quotes = [...(r.mistakes || []), ...(r.aiMistakes || []), ...(r.flags || [])].map((m) => m.quote).filter(Boolean);
  const dl = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" })); a.download = `call-script-${(r.rep || "call").replace(/\s+/g, "-")}-${r.ts}.txt`; a.click(); };
  return (
    <div className="c"><H3>Call script</H3>
      {!open && <button className="g" onClick={() => setOpen(true)}>Show call script</button>}
      {open && !text && <span className="muted">{loading ? "Loading the script..." : "The script is not available for this call."}</span>}
      {open && text && (
        <div>
          <div className="row"><button className="g" onClick={() => navigator.clipboard && navigator.clipboard.writeText(text)}>Copy script</button><button className="g" onClick={dl}>Download (.txt)</button><span className="muted" style={{ fontSize: 13 }}>Lines with a mistake are marked in red.</span></div>
          <div className="scr">
            {lines.length ? lines.map((l, i) => <div key={i} className={"ln" + (lineHasQuote(l.text, quotes) ? " hit" : "") + (seek ? " pl" : "") + (seek && seek.playing && seek.from === l.t ? " now" : "")} title={seek ? "Play this line (click again to stop)" : undefined} onClick={seek ? () => seek(l.t, lines[i + 1] ? lines[i + 1].t : null) : undefined}>{seek && seek.playing && seek.from === l.t ? <span className="atstop" onClick={(e) => { e.stopPropagation(); seek.stop(); }}>⏹ Stop</span> : <span className="tm">{seek ? "▶ " : ""}{mmss(l.t)}</span>}<span className={"who" + (l.who === "Agent" ? " ag" : "")}>{l.who}</span><span>{l.text}</span></div>) : <div style={{ whiteSpace: "pre-wrap" }}>{text}</div>}
          </div>
        </div>)}
    </div>
  );
}

// The call as two lanes over time, with the player built in: play, speed, a moving playhead, and a click on the lanes jumps there.
function CallTimeline({ r, text, audio, title, sub }) {
  const seek = useContext(SeekCtx);
  const L = parseTranscript(text);
  const has = L.length >= 2;
  if (!has && !(audio && audio.state !== "none")) return null;
  const words = (x) => String(x || "").trim().split(/\s+/).filter(Boolean).length;
  const last = L[L.length - 1];
  const total = Math.max((audio && audio.pl.dur) || r.durationSec || 0, last ? last.t + Math.max(3, words(last.text) / 2.6) : 0, 10);
  const pos = (t) => `${Math.min(100, Math.max(0, (t / total) * 100))}%`;
  const blocks = L.map((l, i) => { const next = L[i + 1] ? L[i + 1].t : total; return { who: l.who, t: l.t, len: Math.max(1.2, Math.min(next - l.t, words(l.text) / 2.6 + 0.8)) }; });
  const marks = [
    ...(r.mistakes || []).map((m) => ({ at: toSec(m.at), label: m.mistake, hi: !!m.auto })),
    ...(r.aiMistakes || []).map((m) => ({ at: toSec(m.at), label: m.mistake, hi: m.severity === "High" })),
    ...(r.flags || []).map((m) => ({ at: toSec(m.at), label: m.issue, hi: true })),
  ].filter((m) => m.at != null && m.at <= total);
  const fa = L.find((x) => x.who === "Agent"), fc = L.find((x) => x.who === "Customer");
  const delay = r.openingDelay != null ? r.openingDelay : fa && fc ? Math.max(0, fa.t - (fc.t < fa.t ? fc.t : 0)) : null;
  const gap = fa && delay != null && delay >= 3 ? { from: Math.max(0, fa.t - delay), to: fa.t } : null;
  const clickSeek = (e) => {
    if (!seek) return;
    const rc = e.currentTarget.getBoundingClientRect();
    if (rc.width) seek(Math.max(0, Math.min(total, ((e.clientX - rc.left) / rc.width) * total)));
  };
  const lane = (who, cls) => (
    <div className="tl-lane"><span className="tl-name">{who}</span>
      <div className={"tl-bar " + cls + (seek ? " pl" : "")} onClick={clickSeek}>
        {blocks.filter((b) => b.who === who).map((b, i) => <b key={i} style={{ left: pos(b.t), width: `${(b.len / total) * 100}%` }} />)}
        {who === "Agent" && gap && <div className="tl-gap" style={{ left: pos(gap.from), width: `${((gap.to - gap.from) / total) * 100}%` }} title={`The agent started speaking ${delay} seconds after the customer picked up`}>{delay}s</div>}
      </div>
    </div>
  );
  return (
    <div className="c tl"><H3>{title || "Call timeline"}</H3>{sub && <div className="muted" style={{ margin: "-6px 0 8px", fontSize: 12.5 }}>{sub}</div>}
      {audio && audio.state !== "none" && (
        <div className="tl-ctl">
          {audio.state === "loading" && <span className="muted">Loading the recording...</span>}
          {audio.state === "err" && <span className="muted">The recording is not available. It may have expired or been deleted.</span>}
          {audio.state === "ok" && <>
            <button className="tl-play" onClick={audio.toggle} aria-label={audio.pl.playing ? "Pause" : "Play"}>
              {audio.pl.playing ? <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="3.4" height="12" rx="1" fill="currentColor" /><rect x="9.6" y="2" width="3.4" height="12" rx="1" fill="currentColor" /></svg> : <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.2v11.6a.5.5 0 0 0 .77.42l9-5.8a.5.5 0 0 0 0-.84l-9-5.8A.5.5 0 0 0 4 2.2z" fill="currentColor" /></svg>}
            </button>
            <span className="tl-time">{mmss(audio.pl.cur)} <span className="muted">/ {mmss(total)}</span></span>
            <select value={audio.pl.rate} onChange={(e) => audio.setRate(Number(e.target.value))} aria-label="Playback speed">{[1, 1.25, 1.5, 2].map((x) => <option key={x} value={x}>{x}x</option>)}</select>
            <span className="muted tl-note">{audio.note}</span>
            {audio.onDelete && <button className="g" style={{ padding: "3px 10px", fontSize: 12.5 }} onClick={audio.onDelete}>Delete recording</button>}
          </>}
        </div>)}
      {has && <div className="tl-key"><span><i style={{ background: "var(--accent)" }} />Agent speaking</span><span><i style={{ background: "color-mix(in srgb, var(--mute) 70%, transparent)" }} />Customer speaking</span><span><i style={{ background: "var(--warn)" }} />Mistake</span><span><i style={{ background: "var(--bad)" }} />Serious mistake or late opening</span></div>}
      {has && (
        <div className="tl-wrap">
          <div className="tl-marks">
            {marks.map((m, i) => <button key={i} className={"tl-m" + (m.hi ? " hi" : "") + (seek ? " pl" : "")} style={{ left: pos(m.at) }} title={`${mmss(m.at)}  ${m.label}`} aria-label={`${mmss(m.at)} ${m.label}`} onClick={seek ? () => seek(m.at, m.at + 20) : undefined} />)}
            {audio && audio.state === "ok" && <div className="tl-ph" style={{ left: pos(audio.pl.cur) }} />}
          </div>
          {lane("Agent", "ag")}{lane("Customer", "cu")}
          <div className="tl-axis">{[0, 0.25, 0.5, 0.75, 1].map((f) => <span key={f}>{mmss(total * f)}</span>)}</div>
        </div>)}
    </div>
  );
}

const L = ({ items }) => <ul style={{ margin: 0, paddingLeft: 20 }}>{(items || []).map((x, i) => <li key={i}>{x}</li>)}</ul>;
const H3 = ({ children }) => <h3 style={{ marginTop: 0 }}>{children}</h3>;
const resTag = { yes: "on1", partial: "warn1", no: "bad" };

// one recording of a combined audit: its own player and its own timeline (signed link fetched when the detail opens)
function ClipPlayer({ c, i, r, text }) {
  const [src, setSrc] = useState(""), [st, setSt] = useState("loading");
  const ref = useRef(null);
  const [pl, setPl] = useState({ cur: 0, dur: 0, playing: false, rate: 1 });
  useEffect(() => {
    let on = true;
    api("/api/audio-url?ts=" + encodeURIComponent(c.key)).then(async (res) => { const j = await res.json().catch(() => ({})); if (!on) return; if (res.ok && j.url) { setSrc(j.url); setSt("ok"); } else setSt("err"); }).catch(() => { if (on) setSt("err"); });
    return () => { on = false; };
  }, [c.key]);
  const rr = { ...r, mistakes: [], aiMistakes: [], flags: [], durationSec: null, openingDelay: i === 0 ? r.openingDelay : 0 };
  const seek = st === "ok" && src ? mkSeek(ref, pl.playing) : null;
  return (
    <SeekCtx.Provider value={seek}>
      <StopBtn seek={seek} />
      {src && <audio ref={ref} src={src} preload="metadata" style={{ display: "none" }}
        onTimeUpdate={(e) => { stopAtEnd(e); setPl((p) => ({ ...p, cur: e.target.currentTime })); }} onSeeked={(e) => setPl((p) => ({ ...p, cur: e.target.currentTime }))} onLoadedMetadata={(e) => setPl((p) => ({ ...p, dur: e.target.duration || 0 }))}
        onPlay={() => setPl((p) => ({ ...p, playing: true }))} onPause={() => setPl((p) => ({ ...p, playing: false }))} onEnded={() => setPl((p) => ({ ...p, playing: false }))} />}
      <CallTimeline r={rr} text={text} title={`Call ${i + 1} timeline`} sub={c.name} audio={{
        state: st, pl,
        toggle: () => { const a = ref.current; if (!a) return; if (a.paused) { const pr = a.play(); if (pr && pr.catch) pr.catch(() => {}); } else a.pause(); },
        setRate: (v) => { const a = ref.current; if (a) a.playbackRate = v; setPl((p) => ({ ...p, rate: v })); },
        note: "Saved recording",
      }} />
    </SeekCtx.Provider>);
}

// splits the combined script ("===== CALL 1 of 2 - name =====") into one text per call
const splitCalls = (text) => {
  const parts = String(text || "").split(/^===== CALL \d+ of \d+ - .*=====\s*$/m);
  return parts.length > 1 ? parts.slice(1) : [];
};

function DraftPopup({ r, info, weak, onClose }) {
  const keys = Object.keys(r.sc || {}).filter((k) => !(r.sc[k] && r.sc[k].na));
  const weakSet = new Set(weak.map((w) => w.label));
  const [trainers, setTrainers] = useState(emailFor(info, "trainer") ? [emailFor(info, "trainer")] : []);
  const [to, setTo] = useState(emailFor(info, "trainer"));
  const [sel, setSel] = useState(() => keys.filter((k) => weakSet.has(k)));
  const [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => {
    let on = true;
    api("/api/store").then((res) => res.json()).then((j) => {
      if (!on) return;
      const list = [...new Set((j.amap || []).map((a) => String(a.trainerEmail || "").trim()).filter(Boolean))].sort();
      const own = emailFor(info, "trainer");
      setTrainers(own && !list.includes(own) ? [own, ...list] : list);
    }).catch(() => {});
    return () => { on = false; };
  }, []);
  const toggle = (k) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const go = async () => {
    if (!to) return window.alert("Pick a trainer first. Trainer emails are saved in Settings > Agents.");
    if (!sel.length) return window.alert("Pick at least one focus parameter.");
    setBusy(true);
    await openDraftMail(r, to, keys.filter((k) => sel.includes(k)).map((k) => { const v = r.sc[k]; return k + (v && v.max ? " (" + Math.round((v.s / v.max) * 100) + "%)" : ""); }), note);
    setBusy(false); onClose();
  };
  return createPortal(<div className="mod noprint" style={{ zIndex: 60 }} onClick={onClose}><div className="mbox" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
    <div className="xb"><button className="g" onClick={onClose}>Close ✕</button></div>
    <h2 style={{ margin: "0 0 4px" }}>Send Draft</h2>
    <p className="muted" style={{ marginTop: 0 }}>Pick the trainer and the focus parameters. Your mail app opens with a ready draft and the trainer confirm link. You press Send there.</p>
    <div className="row" style={{ margin: "10px 0" }}><label style={{ fontWeight: 600 }}>Trainer</label>
      <select value={to} onChange={(e) => setTo(e.target.value)} style={{ minWidth: 260 }}><option value="">{trainers.length ? "Select trainer email" : "No trainer emails saved (Settings > Agents)"}</option>{trainers.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
    <div className="muted" style={{ margin: "6px 0" }}>Focus parameters (weak ones are pre-selected)</div>
    <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>{keys.map((k) => { const v = r.sc[k], p = v && v.max ? Math.round((v.s / v.max) * 100) : null, on = sel.includes(k); return (
      <label key={k} className="chip" style={{ cursor: "pointer", padding: "5px 12px", borderColor: on ? "var(--accent, #2563eb)" : undefined, background: on ? "rgba(37,99,235,.12)" : undefined }}>
        <input type="checkbox" checked={on} onChange={() => toggle(k)} style={{ marginRight: 6 }} />{k}{p != null && <span className="muted"> {p}%</span>}</label>); })}</div>
    <textarea placeholder="Note for the trainer (optional)" value={note} onChange={(e) => setNote(e.target.value)} rows={4} style={{ width: "100%", margin: "14px 0 8px", boxSizing: "border-box" }} />
    <div style={{ paddingBottom: 14 }}><button disabled={busy} onClick={go}>Open mail draft</button></div>
  </div></div>, document.body);
}

export function Detail({ r, info, params, weakPct, taskMap, onSend, busy, script, audioUrl, onDelete, mailBtns, onContinue }) {
  const [cont, setCont] = useState({ busy: false, msg: "", err: "" });
  const clips = Array.isArray(r.clips) && r.clips.length > 1 ? r.clips : null;
  const audioRef = useRef(null);
  const [audioSrc, setAudioSrc] = useState(audioUrl || ""), [audioSt, setAudioSt] = useState(audioUrl ? "ok" : r.hasAudio && !clips ? "loading" : "none");
  const [pl, setPl] = useState({ cur: 0, dur: 0, playing: false, rate: 1 });
  // the recording: either still open in this browser tab (audit page), or the saved one, fetched with a short-lived link
  useEffect(() => {
    let on = true;
    setPl({ cur: 0, dur: 0, playing: false, rate: 1 });
    if (audioUrl) { setAudioSrc(audioUrl); setAudioSt("ok"); }
    else if (r.hasAudio && !clips) {
      setAudioSrc(""); setAudioSt("loading");
      api("/api/audio-url?ts=" + r.ts).then(async (res) => { const j = await res.json(); if (!on) return; if (res.ok && j.url) { setAudioSrc(j.url); setAudioSt("ok"); } else setAudioSt("err"); }).catch(() => { if (on) setAudioSt("err"); });
    } else { setAudioSrc(""); setAudioSt("none"); }
    return () => { on = false; };
  }, [r.ts, audioUrl, r.hasAudio]);
  const [scriptText, setScriptText] = useState(script || r.transcript || ""), [scriptLoading, setScriptLoading] = useState(false);
  useEffect(() => {
    let on = true;
    const pre = script || r.transcript || "";
    setScriptText(pre);
    if (!pre) {
      setScriptLoading(true);
      api("/api/script?ts=" + r.ts).then(async (res) => { const j = await res.json(); if (on && res.ok && j.transcript) setScriptText(j.transcript); }).catch(() => {}).finally(() => { if (on) setScriptLoading(false); });
    }
    return () => { on = false; };
  }, [r.ts, script, r.transcript, r.continuation && r.continuation.at]);
  const seekFn = audioSt === "ok" && audioSrc ? mkSeek(audioRef, pl.playing) : null;
  const weak = weakParams(r, params, weakPct);
  const mine = (r.tasks || []).map((t) => ({ ...t, ...(taskMap[t.id] || {}) }));
  const mand = r.mandatory || [];
  const mail = r.mail || {};
  const [draftOpen, setDraftOpen] = useState(false);
  const err = [mail.agentErr, mail.trainerErr, mail.tlErr, mail.err].filter(Boolean);
  return (
    <SeekCtx.Provider value={seekFn}>
    <StopBtn seek={seekFn} />
    <div>
      <div className="c" style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
        {notScored(r) ? <div className="ring"><b style={{ fontSize: 15, textAlign: "center" }}>Not scored</b></div> : <Ring p={r.total} />}
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontSize: 18, fontWeight: 600 }}>{r.rep} <span className="muted" style={{ fontSize: 14.5, fontWeight: 400, marginLeft: 6 }}>{info.center}, TL {info.tl || "-"}</span> <span className={"tag " + (r.outcome === "Likely Sale" ? "on1" : r.outcome === "Lost" ? "bad" : "warn1")} style={{ marginLeft: 6 }}>{r.outcome}</span>{r.naCount > 0 && <span className="tag own" style={{ marginLeft: 6 }} title="Parameters not scored because the agent had no fair chance (benefit of doubt)">BOD: {r.naCount}</span>}{r.incomplete && <span className="tag bad" style={{ marginLeft: 6 }} title={r.incompleteReason || "Some parameters were not scored"}>Call cut / incomplete</span>}{r.followup && <span className="tag own" style={{ marginLeft: 6 }} title={"Earlier audited calls of this customer: " + (r.followup.prev || []).map((p) => `${p.date}: ${p.total}%${p.outcome ? `, ${p.outcome}` : ""}`).join(" | ")}>Follow-up call #{r.followup.n}</span>}{clips && <span className="tag own" style={{ marginLeft: 6 }} title={"This audit scored " + clips.length + " calls of this customer together as one conversation"}>Combined audit · {clips.length} calls</span>}</div>
          <div style={{ margin: "6px 0" }}><span className="muted">Customer</span> <b>{r.customer || "-"}</b>{r.contactId ? <span><span className="muted" style={{ marginLeft: 14 }}>Contact ID</span> <b>{r.contactId}</b></span> : null}</div>
          {r.openingDelay != null && <div style={{ margin: "4px 0" }}><span className={"tag " + ((r.delayPenalty || 0) > 0 ? "bad" : "on1")}>Opening delay: {r.openingDelay}s{(r.delayPenalty || 0) > 0 ? ` (-${r.delayPenalty} points taken off the opening)` : " (OK)"}</span></div>}
          <p style={{ margin: "4px 0" }}>{r.summary}</p>
          {r.continued && r.continuation && <div style={{ margin: "6px 0" }}><span className="tag on1">Continuation added</span> <span className="muted" style={{ fontSize: 13 }}>{r.continuation.file}. Re-scored together: {r.continuation.prevTotal}% to {r.total}%</span></div>}
          {onContinue && !r.continued && (r.naCount > 0 || r.incomplete) && (
            <div style={{ margin: "8px 0" }}>
              <label className="g" style={{ display: "inline-block", padding: "6px 12px", fontSize: 13.5, cursor: cont.busy ? "default" : "pointer", opacity: cont.busy ? 0.6 : 1, border: "1px solid var(--line, #ccd)", borderRadius: 8 }}>
                + Add continuation call
                <input type="file" accept="audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.amr,.mp4" disabled={cont.busy} style={{ display: "none" }} onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return; setCont({ busy: true, msg: "Starting...", err: "" }); onContinue(f, (m) => setCont((c) => ({ ...c, msg: m }))).then(() => setCont({ busy: false, msg: "", err: "" })).catch((x) => setCont({ busy: false, msg: "", err: x.message || "Failed" })); }} />
              </label>
              <span className="muted" style={{ marginLeft: 10, fontSize: 13 }}>{cont.busy ? cont.msg : "Upload the agent's next call. Both calls are scored together and the BOD topics are scored from call 2."}</span>
              {cont.err && <div style={{ color: "var(--bad)", fontSize: 13, marginTop: 4 }}>{cont.err}</div>}
            </div>)}
          <small className="muted" style={{ display: "flex", gap: 14, flexWrap: "wrap" }}><span>{r.date}</span><span>Auditor: <b style={{ color: "var(--text)" }}>{r.auditor || "-"}</b></span><span>{r.type}</span>{r.durationSec ? <span>{fmtDur(r.durationSec)} min</span> : null}<span>{r.file}</span></small>
        </div>
      </div>
      {audioSrc && <audio ref={audioRef} src={audioSrc} preload="metadata" style={{ display: "none" }}
        onTimeUpdate={(e) => { stopAtEnd(e); setPl((p) => ({ ...p, cur: e.target.currentTime })); }} onSeeked={(e) => setPl((p) => ({ ...p, cur: e.target.currentTime }))} onLoadedMetadata={(e) => setPl((p) => ({ ...p, dur: e.target.duration || 0 }))}
        onPlay={() => setPl((p) => ({ ...p, playing: true }))} onPause={() => setPl((p) => ({ ...p, playing: false }))} onEnded={() => setPl((p) => ({ ...p, playing: false }))} />}
      {clips && (
        <div><H3 >Call recordings ({clips.length})</H3>
          <p className="muted" style={{ margin: "0 0 10px", fontSize: 13 }}>One combined audit of {clips.length} calls of this customer - each recording plays separately:</p>
          {(() => { const segs = splitCalls(scriptText); return clips.map((c, i) => <ClipPlayer key={c.key} c={c} i={i} r={r} text={segs[i] || ""} />); })()}
        </div>)}
      {!clips && <CallTimeline r={r} text={scriptText} audio={audioSt === "none" ? null : {
        state: audioSt, pl,
        toggle: () => { const a = audioRef.current; if (!a) return; if (a.paused) { const pr = a.play(); if (pr && pr.catch) pr.catch(() => {}); } else a.pause(); },
        setRate: (v) => { const a = audioRef.current; if (a) a.playbackRate = v; setPl((p) => ({ ...p, rate: v })); },
        note: audioUrl ? "This recording stays only in this browser tab." : r.audioExp ? "Saved until " + new Date(r.audioExp).toLocaleDateString("en-GB") : "Saved recording",
        onDelete: onSend && r.hasAudio && !audioUrl ? async () => { if (!window.confirm("Delete the saved recording of this call? This cannot be undone.")) return; const res = await api("/api/audio?ts=" + r.ts, { method: "DELETE" }); if (res.ok) { setAudioSt("none"); setAudioSrc(""); } } : null,
      }} />}
      {r.cmp && (
        <div className="c"><H3>Vs last call</H3>
          {r.cmp.delta == null ? <span className="muted">First audit for this agent. The comparison starts from the next call.</span> : (
            <div>
              <div style={{ marginBottom: 6 }}><span className={"tag " + (r.cmp.status === "Improved" ? "on1" : r.cmp.status === "Declined" ? "bad" : "warn1")}>{r.cmp.status}</span> <b>{r.cmp.delta > 0 ? "+" : ""}{r.cmp.delta} pts</b> <span className="muted">({r.cmp.prev}% on {r.cmp.prevDate} → {r.total}%)</span></div>
              {r.cmp.up.length > 0 && <div style={{ color: "var(--good)" }}>Improved: {r.cmp.up.map((x) => `${x.k} (+${x.d}%)`).join(", ")}</div>}
              {r.cmp.down.length > 0 && <div style={{ color: "var(--bad)" }}>Dropped: {r.cmp.down.map((x) => `${x.k} (${x.d}%)`).join(", ")}</div>}
            </div>)}
        </div>)}
      <div className="c"><H3>Who needs to act</H3>
        {!weak.length ? <span style={{ color: "var(--good)" }}>No weak parameters. Nothing to follow up.</span> : (
          <div>
            {["Trainer", "TL"].map((o) => { const w = weak.filter((x) => x.owner === o); if (!w.length) return null; const tk = mine.find((t) => t.owner === o); return (
              <div className="f" key={o} style={{ borderLeftColor: tk && tk.status === "Submitted" ? "var(--good)" : "var(--warn)" }}>
                <b>{o === "Trainer" ? "Trainer" : "Team Leader"}</b> <span className={"tag " + (tk && tk.status === "Submitted" ? "on1" : "warn1")}>{tk ? (tk.status === "Submitted" ? "Done" : "Waiting") : "Not sent"}</span>
                <div>{w.map((x) => `${x.label} (${x.pct}%)`).join(", ")}</div>
                {tk && tk.status === "Submitted" && <div className="muted">{tk.trainer} · {tk.action}{tk.trainDate ? ` · ${tk.trainDate}` : ""}{tk.nextReview ? ` · next review ${tk.nextReview}` : ""}{tk.ackAt ? " · agent acknowledged" : ""}{tk.notes ? <div>{tk.notes}</div> : null}</div>}
              </div>); })}
          </div>)}
        <div className="row" style={{ marginTop: 8 }}>
          <span className={"tag " + (mail.agent ? "on1" : "off1")}>Audit email: {mail.agent ? "sent" : "not sent"}</span>
        </div>
        {err.length > 0 && <div style={{ color: "var(--bad)", fontSize: 13 }}>{err.join(" | ")}</div>}
        {onSend && <div className="row noprint" style={{ marginTop: 8 }}>
          <button className="g" disabled={busy} onClick={() => onSend("agent")}>Email audit to agent</button>
          {weak.length > 0 && <button className="g" disabled={busy} onClick={() => onSend("tasks")}>{(r.tasks || []).length ? "Resend follow-ups" : "Send follow-ups"}</button>}
        </div>}
        {(onSend || mailBtns) && <div className="row noprint" style={{ marginTop: 8 }}>
          <span className="muted" style={{ fontSize: 13 }}>Open in your mail app:</span>
          {["agent", "trainer", "tl"].map((w) => <button key={w} className="g" title={emailFor(info, w) ? "To: " + emailFor(info, w) : "No " + WHO[w] + " email saved (Settings > Agents)"} onClick={() => openAuditMail(r, info, w)}>{"Mail " + WHO[w]}{emailFor(info, w) ? "" : " (no email)"}</button>)}
          <button onClick={() => setDraftOpen(true)}>Send Draft</button>
          {draftOpen && <DraftPopup r={r} info={info} weak={weak} onClose={() => setDraftOpen(false)} />}
        </div>}
      </div>
      <div className="c" style={{ borderLeft: "4px solid var(--bad)" }}><H3>Why the sale did / didn't happen</H3>{r.why}</div>
      <div className="c"><H3>Parameter scores{bodN(r) > 0 && <span className="tag own" style={{ marginLeft: 8, fontSize: 12 }}>BOD: {bodN(r)} of {Object.keys(r.sc).length}</span>}</H3>
        {Object.entries(r.sc).map(([k, v]) => { if (v.na) return (<div key={k}><div className="bar"><label>{k} <span className="tag own" style={{ fontSize: 10, padding: "0 6px" }}>{ownerOf(params, k)}</span></label><i /><b title={v.reason || ""}>BOD</b></div><div className="muted" style={{ fontSize: 12.5, margin: "-2px 0 6px" }}>Benefit of doubt, not scored: {v.reason}</div></div>); const p = (v.s / v.max) * 100; return (
          <div className="bar" key={k}><label>{k} <span className="tag own" style={{ fontSize: 10, padding: "0 6px" }}>{ownerOf(params, k)}</span></label><i><s style={{ width: `${p}%`, background: colr(p) }} /></i><b>{Math.round(p)}%</b></div>); })}
      </div>
      <div className="c"><H3>Mistakes and how to fix them</H3>
        {!(r.mistakes || []).length && <span className="muted">No mistakes recorded.</span>}
        {(r.mistakes || []).map((m, i) => <div className="f" key={i}><b>{m.mistake}</b>{m.parameter && <span className="tag own" style={{ marginLeft: 8, fontSize: 11 }}>{m.parameter}</span>}<At v={m.at} /><Unv v={m.verified} />{m.quote ? <div className="q">"{m.quote}"</div> : null}<div>Say it like this: {m.fix}</div></div>)}</div>
      {(r.aiMistakes || []).length > 0 && <div className="c"><H3>Other mistakes found by the AI <span className="muted" style={{ fontWeight: 600, fontSize: 13 }}>(not limited to the parameters)</span></H3>
        {r.aiMistakes.map((m, i) => <div className="f" key={i} style={{ borderLeftColor: m.severity === "High" ? "var(--bad)" : m.severity === "Low" ? "var(--mute)" : "var(--warn)" }}><b>{m.mistake}</b><span className="tag own" style={{ marginLeft: 8, fontSize: 11 }}>{m.category}</span><span className={"tag " + (m.severity === "High" ? "bad" : m.severity === "Low" ? "off1" : "warn1")} style={{ marginLeft: 6, fontSize: 11 }}>{m.severity}</span><At v={m.at} /><Unv v={m.verified} />{m.quote ? <div className="q">"{m.quote}"</div> : null}{m.why ? <div className="muted">{m.why}</div> : null}<div>Say it like this: {m.fix}</div></div>)}</div>}
      {mand.length > 0 && <div className="c"><H3>Mandatory statements</H3>
        {mand.map((m, i) => <div className="f" key={i} style={{ borderLeftColor: m.result === "yes" ? "var(--good)" : m.result === "partial" ? "var(--warn)" : "var(--bad)" }}><span className={"tag " + (resTag[m.result] || "off1")}>{m.result}</span> {m.statement}{m.evidence ? <div className="q">"{m.evidence}"</div> : null}</div>)}</div>}
      <div className="c"><H3>Compliance flags</H3>
        {!(r.flags || []).length && <span style={{ color: "var(--good)" }}>No major issues found.</span>}
        {(r.flags || []).map((f, i) => <div className="f" key={i}><b>{f.issue}</b> ({f.severity})<At v={f.at} /><Unv v={f.verified} /><div className="q">"{f.quote}"</div><div>Fix: {f.fix}</div></div>)}</div>
      <div className="c"><H3>Objections</H3>
        {!(r.objections || []).length && <span className="muted">No objections in this call.</span>}
        {(r.objections || []).map((o, i) => <div className="f" key={i} style={{ borderLeftColor: o.handled ? "var(--good)" : "var(--bad)" }}><b>{o.objection}</b> <span className={"tag " + (o.handled ? "on1" : "bad")}>{o.handled ? "Handled" : "Not handled"}</span>{o.better && <div>Better reply: {o.better}</div>}</div>)}</div>
      <div className="c"><H3>What went well</H3><L items={r.strengths} /></div>
      <div className="c"><H3>Missed opportunities</H3><L items={r.missed} /></div>
      <div className="c" style={{ borderLeft: "4px solid var(--good)" }}><H3>Steps to improve sales</H3><L items={r.tips} /></div>
      <ScriptBox r={r} text={scriptText} loading={scriptLoading} />
      {onDelete && <div className="c noprint"><div className="row" style={{ marginBottom: 0 }}><button className="g dng" disabled={busy} onClick={onDelete}>Delete this audit</button><span className="muted" style={{ fontSize: 13 }}>Removes this audit with its script, its recording and its follow-ups. This cannot be undone.</span></div></div>}
    </div>
    </SeekCtx.Provider>
  );
}

// instant placeholder while data arrives: grey blocks with a moving shine instead of a blank "Loading..."
export function Skl() {
  return (
    <div className="sklwrap" aria-busy="true" aria-label="Loading">
      <div className="skl sklbar" />
      <div className="sklrow">{[0, 1, 2, 3].map((i) => <div className="skl sklcard" key={i} />)}</div>
      <div className="skl sklblock" />
      <div className="skl sklblock" style={{ height: 130 }} />
    </div>
  );
}

export function Gate({ S, title, children }) {
  if (!S.ready) return <Skl />;
  if (S.locked) return <Lock title={title} wrong={S.wrong} onUnlock={S.unlock} />;
  if (!S.configured || S.error) return <Setup error={S.error} />;
  return children;
}

const NAVG = [
  ["Review", [["/dashboard", "Dashboard", "◈"], ["/calls", "Audited calls", "☎"], ["/mistakes", "AI Mistakes", "⚠"], ["/followups", "Follow-ups", "✔"], ["/history", "History", "☰"]]],
  ["People", [["/agents", "Agents", "☻"], ["/auditors", "Auditors", "✦"], ["/centres", "Centres", "⬢"], ["/hierarchy", "Hierarchy", "⛓"]]],
  ["Manage", [["/feedback", "Feedback", "✉"], ["/archive", "Recordings archive", "⛁"], ["/settings", "Settings", "⚙"]]],
];
export function AdminNav({ active, S, sub }) {
  const sv = S.save || { s: "idle" };
  return (
    <header className="top">
      <div className="brand"><img src="/logo.png" alt="Infinity Smart Service" className="brandlogo" /><div><b>Sales Call Audit</b><span>{sub}</span></div></div>
      <nav className="tabs"><a href="/audit" className="runa"><i className="ni" aria-hidden="true">＋</i>Run audits</a>{NAVG.map(([g, items]) => <div className={"nvg" + (g === "Manage" ? " end" : "")} key={g}><span className="nvl">{g}</span>{items.map(([h, n, ic]) => <Link key={h} href={h} prefetch={true} className={active === h ? "on" : ""}><i className="ni" aria-hidden="true">{ic}</i>{n}</Link>)}</div>)}</nav>
      {sv.s !== "idle" && <span className={"tag " + (sv.s === "error" ? "bad" : sv.s === "saving" ? "warn1" : "on1")} style={{ background: "var(--card)" }}>{sv.s === "saving" ? "Saving..." : sv.s === "saved" ? "Saved ✓" : "Save failed: " + sv.msg}</span>}
      <ThemePicker />
    </header>
  );
}

// ---- Premium building blocks (performance pages) ----
export function Stat({ icon, label, value, sub, tone, onClick }) {
  return (
    <div className={"kcard" + (tone ? " " + tone : "") + (onClick ? " click" : "")} onClick={onClick} role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} onKeyDown={onClick ? (e) => { if (e.key === "Enter") onClick(); } : undefined}>
      <span className="kico" aria-hidden="true">{icon}</span>
      <div><span className="klab">{label}</span><b className="kval">{value}</b>{sub ? <span className="ksub">{sub}</span> : null}</div>
    </div>
  );
}

// mini column spark: data = [{label, v}] where v is 0..100
export function Spark({ data, weak = 60 }) {
  if (!data.length) return <span className="muted" style={{ fontSize: 12 }}>-</span>;
  return (
    <span className="spark" role="img" aria-label="Score trend">
      {data.map((d, i) => <i key={i} title={`${d.label}: ${Math.round(d.v)}%`} className={d.v < weak ? "bad" : d.v >= 80 ? "good" : ""} style={{ height: Math.max(8, Math.round(d.v * 0.36)) + "%" }} />)}
    </span>
  );
}

export function PassPill({ pass, fail }) {
  const tot = pass + fail;
  return (
    <span className="ppill" title={`${pass} pass, ${fail} fail`}>
      <i style={{ width: (tot ? (pass / tot) * 100 : 0) + "%" }} />
      <b>{tot ? Math.round((pass / tot) * 100) : 0}%</b>
    </span>
  );
}

export function Grade({ v, weak = 60 }) {
  if (v == null) return <span className="muted">-</span>;
  return <span className={"grade " + (v < weak ? "bad" : v >= 80 ? "good" : "mid")}>{Math.round(v)}%</span>;
}

// ---- Click-to-open popup: summary tiles + the individual audits behind a card ----
const dShort = (ts) => new Date(ts).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) + " " + new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
export function Drill({ pop, onClose, info, params, weakPct, passMark = 70, taskMap = {}, onHistory }) {
  const [sel, setSel] = useState(null);
  if (!pop) return null;
  const items = [...(pop.items || [])].sort((a, b) => b.ts - a.ts);
  if (sel) return <Modal onClose={onClose}><div className="row" style={{ marginBottom: 6 }}><button className="g" onClick={() => setSel(null)}>← Back to {pop.title}</button></div><Detail key={sel.ts} r={sel} info={info(sel)} params={params} weakPct={weakPct} taskMap={taskMap} mailBtns /></Modal>;
  return (
    <Modal onClose={onClose}>
      <div className="dr-h"><h2>{pop.title}</h2>{pop.sub ? <p>{pop.sub}</p> : null}</div>
      {pop.stats && pop.stats.length > 0 && <div className="dr-s">{pop.stats.map((x, i) => <div key={i}><b>{x.v}</b><span>{x.l}</span></div>)}</div>}
      {pop.extra}
      <div className="row" style={{ margin: "14px 0 6px" }}><h3 style={{ margin: 0, flex: 1 }}>{items.length} audit{items.length === 1 ? "" : "s"} <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>click a call to open it</span></h3>{onHistory && pop.hist ? <button className="g" onClick={() => onHistory(pop.hist)}>Open in Audit history</button> : null}</div>
      {!items.length ? <div className="empty">No audits here.</div> : (
        <div className="sc" style={{ maxHeight: 360 }}><table className="t"><thead><tr><th className="l">Date</th><th className="l">Agent</th><th className="l">Auditor</th><th className="l">Customer</th><th>Score</th><th>Result</th><th>Mistakes</th><th>BOD</th></tr></thead>
          <tbody>{items.map((h) => <tr key={h.ts} className="rowlink" onClick={() => setSel(h)}><td className="l">{dShort(h.ts)}</td><td className="l"><b>{h.rep}</b></td><td className="l">{h.auditor || "-"}</td><td className="l">{h.customer || "-"}</td><td>{notScored(h) ? <span className="tag own">Not scored</span> : <Grade v={h.total} weak={weakPct} />}</td><td><span className={"tag " + (notScored(h) ? "own" : h.total >= passMark ? "on1" : "bad")}>{notScored(h) ? "BOD" : h.total >= passMark ? "Pass" : "Fail"}</span></td><td>{(h.mistakes || []).length}</td><td>{bodN(h)}</td></tr>)}</tbody></table></div>)}
    </Modal>
  );
                                                                                                                                                                 }
