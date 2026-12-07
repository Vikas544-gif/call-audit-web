"use client";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_PARAMS, CENTERS, MCFG } from "../../lib/defaults";

export { TENURES, STRATS, STATUSES, CTYPES, SRCS } from "../../lib/defaults";
export const colr = (p) => (p >= 75 ? "#14825f" : p >= 50 ? "#c9890f" : "#c73a2e");
// only the cells that matter get a colour: weak (below the weak limit) and strong (80 and above)
export const heat = (p, weak = 60) => (p == null ? "transparent" : p < weak ? "rgba(199,58,46,.16)" : p >= 80 ? "rgba(20,130,95,.16)" : "transparent");
export const rd = (n) => Math.round(n * 10) / 10;
export const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export const uniq = (a) => [...new Set(a.filter(Boolean))].sort();
export { wkLbl } from "../../lib/filters";
// 754 -> "12:34", 3725 -> "1:02:05"
export const fmtDur = (sec) => {
  if (sec == null || isNaN(sec) || sec < 0) return "-";
  const s = Math.round(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ":" + String(m).padStart(2, "0") : String(m)) + ":" + String(x).padStart(2, "0");
};
export const pct = (v) => (v == null || isNaN(v) ? "-" : Math.round(v) + "%");
export const fixA = (arr) => (Array.isArray(arr) ? arr : []).filter((a) => a && a.ts && a.rep).map((a) => ({ ...a, sc: a.sc || {}, mistakes: a.mistakes || [], mandatory: a.mandatory || [], tasks: a.tasks || [] }));
export const mandScore = (a) => { const m = a.mandatory || []; return m.length ? (m.reduce((x, y) => x + (y.result === "yes" ? 1 : y.result === "partial" ? 0.5 : 0), 0) / m.length) * 100 : null; };

export const getPass = () => { try { return localStorage.getItem("cap") || ""; } catch { return ""; } };
export const setPass = (v) => { try { localStorage.setItem("cap", v); } catch {} };
export const api = (path, o = {}) => fetch(path, { ...o, headers: { ...(o.headers || {}), "x-pass": getPass(), ...(o.body ? { "content-type": "application/json" } : {}) } });
const rd1 = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

let lastTs = 0;
export const nextTs = () => { let t = Date.now(); if (t <= lastTs) t = lastTs + 1; lastTs = t; return t; };

export function dl(name, rows) {
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" }));
  a.download = name; a.click();
}

const KEYMAP = { params: "params3", centers: "centers", amap: "amap", mcfg: "mcfg3", auditors: "auditors" };

// scope "audit" = audit page (config only) | "full" = dashboard (everything, admin only)
export function useStore(scope) {
  const [st, setSt] = useState({ ready: false, locked: false, configured: true, role: "", error: "" });
  const [params, setParams] = useState(DEFAULT_PARAMS), [centers, setCenters] = useState(CENTERS), [amap, setAmap] = useState([]), [mcfg, setMcfg] = useState(MCFG), [auditors, setAuditors] = useState([]);
  const [audits, setAudits] = useState([]), [tasks, setTasks] = useState([]);
  const timers = useRef({});

  const [save, setSave] = useState({ s: "idle", msg: "" });
  const doSave = async (k, v) => {
    setSave({ s: "saving", msg: "" });
    try {
      const r = await api("/api/store", { method: "POST", body: JSON.stringify({ action: "set", key: KEYMAP[k], value: v }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Save failed (${r.status})`);
      setSave({ s: "saved", msg: "" });
    } catch (e) { setSave({ s: "error", msg: e.message || "Network error" }); }
  };
  // typing is saved after a short pause; buttons (add, remove, import) pass now=true and save at once
  const persist = (k, v, now) => {
    clearTimeout(timers.current[k]);
    if (now) { timers.current[k] = null; return doSave(k, v); }
    setSave({ s: "saving", msg: "" });
    timers.current[k] = setTimeout(() => { timers.current[k] = null; doSave(k, v); }, 500);
  };
  useEffect(() => {
    const warn = (e) => { if (Object.values(timers.current).some(Boolean)) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  const loadTasks = async () => { try { const r = await api("/api/training"); if (r.ok) setTasks((await r.json()).tasks || []); } catch {} };
  // the last visit's data is kept in this tab, so the page paints at once and a background fetch freshens it
  const CKEY = "storeCache:" + (scope === "audit" ? "audit" : "full");
  const readCache = () => { try { return JSON.parse(sessionStorage.getItem(CKEY)); } catch { return null; } };
  const writeCache = (j) => { try { sessionStorage.setItem(CKEY, JSON.stringify({ t: Date.now(), role: j.role, params3: j.params3, centers: j.centers, amap: j.amap, mcfg3: j.mcfg3, auditors: j.auditors, audits: scope === "audit" ? undefined : j.audits })); } catch {} };
  const applyData = (j) => {
    setParams(j.params3 && j.params3.length ? j.params3 : DEFAULT_PARAMS);
    setCenters(j.centers || CENTERS);
    setAmap(j.amap || []);
    setMcfg({ ...MCFG, ...(j.mcfg3 || {}) });
    setAuditors(Array.isArray(j.auditors) ? j.auditors : []);
    if (scope !== "audit") setAudits(fixA(j.audits));
  };
  const refresh = async () => {
    try {
      const r = await api("/api/store");
      if (!r.ok) return;
      const j = await r.json();
      if (Array.isArray(j.audits)) { setAudits(fixA(j.audits)); writeCache(j); }
      loadTasks();
    } catch {}
  };
  const load = async () => {
    const cached = readCache();
    let warm = false;
    if (cached && cached.role) { applyData(cached); setSt({ ready: true, locked: false, configured: true, role: cached.role, error: "" }); warm = true; }
    try {
      const r = await api("/api/store" + (scope === "audit" ? "?scope=audit" : ""));
      if (r.status === 401 || r.status === 403) { try { sessionStorage.removeItem(CKEY); } catch {} setSt({ ready: true, locked: true, configured: true, role: "", error: "", wrong: Boolean(getPass()) }); return; }
      const j = await r.json();
      if (!j.configured) { setSt({ ready: true, locked: false, configured: false, role: j.role || "", error: "" }); return; }
      applyData(j);
      writeCache(j);
      if (scope !== "audit") {
        // bring over the agent list typed on an older version (saved in this browser)
        if (!j.amap) { const la = rd1("amap", null); if (la && la.length) { setAmap(la); persist("amap", la); } }
        if (!j.centers) { const lc = rd1("centers", null); if (lc && lc.length) { setCenters(lc); persist("centers", lc); } }
        loadTasks();
      }
      setSt({ ready: true, locked: false, configured: true, role: j.role, error: "" });
    } catch (e) { if (!warm) setSt({ ready: true, locked: false, configured: true, role: "", error: e.message || "Network error" }); }
  };
  useEffect(() => { load(); }, []);
  const unlock = (p) => { setPass(p); setSt((s) => ({ ...s, ready: false })); load(); };

  return {
    ...st, params, centers, amap, mcfg, auditors, audits, tasks, setAudits, setTasks, refresh, loadTasks, unlock, reload: load,
    save,
    saveParams: (v, now) => { setParams(v); return persist("params", v, now); },
    saveCenters: (v, now) => { setCenters(v); return persist("centers", v, now); },
    saveMap: (v, now) => { setAmap(v); return persist("amap", v, now); },
    saveCfg: (v, now) => { setMcfg(v); return persist("mcfg", v, now); },
    saveAuditors: (v, now) => { setAuditors(v); return persist("auditors", v, now); },
  };
}
