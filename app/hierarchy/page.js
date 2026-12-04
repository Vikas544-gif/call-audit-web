"use client";
import { useMemo, useState } from "react";
import { useStore } from "../components/data";
import { Gate, AdminNav } from "../components/ui";
import OrgSettings, { orgOf } from "../components/OrgSettings";
import { infoOf } from "../../lib/filters";

const low = (s) => String(s || "").trim().toLowerCase();

function Node({ role, name, email, warn, extra, children, tone, hint }) {
  return (
    <div className={"hn " + (tone || "")}>
      <div className="hr">{role}</div>
      <div className="hnm">{name || <span className="muted">Not set</span>}</div>
      {email ? <div className="hem">{email}</div> : warn && name ? <div className="hwarn">No email set</div> : null}
      {hint ? <div className="hem">{hint}</div> : null}
      {extra}
      {children}
    </div>
  );
}

function Tl({ name, email, agents, open, setOpen }) {
  const act = agents.filter((a) => a.active !== false);
  const k = "tl:" + name + agents.length;
  return (
    <Node role="Team Leader" name={name} email={email} warn tone="tl" extra={
      <button className="g hb" onClick={() => setOpen((o) => ({ ...o, [k]: !o[k] }))}>{open[k] ? "▾" : "▸"} {act.length} agent{act.length === 1 ? "" : "s"}</button>}>
      {open[k] && <ul className="hl">{act.map((a) => <li key={a.name}>{a.name}</li>)}{!act.length && <li className="muted">No active agents</li>}</ul>}
    </Node>
  );
}

export default function HierarchyPage() {
  const S = useStore("full");
  const { amap, centers, mcfg, auditors, audits } = S;
  const org = orgOf(mcfg);
  const [open, setOpen] = useState({}), [edit, setEdit] = useState(false), [cv, setCv] = useState("All");

  // the auditor who audited each centre most (from the audit history), used when no centre is picked in Settings
  const autoQa = useMemo(() => {
    const m = {};
    (audits || []).forEach((h) => {
      const c = (infoOf(amap || [], h) || {}).center;
      if (!c || !h.auditor) return;
      m[c] = m[c] || {};
      m[c][h.auditor] = (m[c][h.auditor] || 0) + 1;
    });
    return Object.fromEntries(Object.entries(m).map(([c, v]) => [c, Object.entries(v).sort((a, b) => b[1] - a[1]).map((x) => x[0])]));
  }, [audits, amap]);

  const cols = useMemo(() => (centers || []).filter((c) => cv === "All" || c === cv).map((c) => {
    const ag = (amap || []).filter((a) => a.center === c && a.tl);
    const tls = [...new Set(ag.map((a) => a.tl))].sort();
    const trs = org.trainers.filter((t) => t.center === c);
    const byTr = Object.fromEntries(trs.map((t, i) => [i, []]));
    const noTr = [];
    tls.forEach((tl) => {
      const mine = ag.filter((a) => a.tl === tl);
      const cnt = {};
      mine.forEach((a) => { const e = low(a.trainerEmail); if (e) cnt[e] = (cnt[e] || 0) + 1; });
      const best = Object.entries(cnt).sort((x, y) => y[1] - x[1])[0];
      const ti = best ? trs.findIndex((t) => low(t.email) === best[0]) : -1;
      const tlEmail = (mine.find((a) => /@/.test(a.tlEmail || "")) || {}).tlEmail || "";
      (ti >= 0 ? byTr[ti] : noTr).push({ tl, tlEmail, agents: mine });
    });
    const set = (auditors || []).map((a) => (typeof a === "string" ? a : a && a.name)).filter((a) => org.qa[a] === c);
    const ppl = org.qaPeople.filter((x) => x.center === c);
    const qa = ppl.length ? ppl : (set.length ? set : (autoQa[c] || []).slice(0, 1)).map((n) => ({ name: n, email: "" }));
    const auto = !ppl.length && !set.length;
    if (trs.length === 1 && noTr.length) { byTr[0].push(...noTr.splice(0)); }
    return { c, trs, byTr, noTr, qa, auto, total: ag.filter((a) => a.active !== false).length };
  }), [amap, centers, auditors, mcfg, cv, autoQa]);

  const heads = org.heads;
  const allTl = cols.flatMap((x) => [...x.noTr, ...Object.values(x.byTr).flat()]);
  return (
    <Gate S={S} title="Hierarchy">
      <AdminNav active="/hierarchy" S={S} sub="Hierarchy" />
      <style>{`
        .hn{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:9px 12px;margin:8px 0;min-width:170px}
        .hn.tl{border-color:rgba(120,90,255,.45)}.hn.cn{background:var(--soft)}.hn.qa{border-left:4px solid #e04a8d}.hn.tr{border-left:4px solid #6a7cff}
        .hn.empty{border-style:dashed;background:transparent}
        .hr{font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--mute)}
        .hnm{font-weight:700;margin-top:2px}.hem{font-size:11px;color:var(--mute);word-break:break-all}
        .hwarn{font-size:11px;color:#c47a00;margin-top:2px}
        .hb{margin-top:6px;padding:2px 8px;font-size:12px}
        .hl{margin:6px 0 0;padding-left:16px;font-size:13px}
        .htop{display:flex;flex-direction:column;align-items:center}
        .hrow{display:flex;gap:10px;flex-wrap:wrap}
        .hscroll{overflow-x:auto;padding-bottom:14px}
        .hcols{display:grid;gap:16px;align-items:start;min-width:min-content}
        .hcolw{position:relative;padding-top:22px}
        .hcolw::before{content:"";position:absolute;top:0;left:50%;height:22px;border-left:2px solid var(--line)}
        .hcolw::after{content:"";position:absolute;top:0;left:-8px;right:-8px;border-top:2px solid var(--line)}
        .hcolw:first-child::after{left:50%}.hcolw:last-child::after{right:50%}.hcolw:only-child::after{display:none}
        .hnest{margin-left:14px;border-left:2px solid var(--line);padding-left:12px}
        .hqm{position:relative;padding-bottom:0}
        .hqm::after{content:"";display:block;height:0}
        .hdown{width:0;height:14px;border-left:2px solid var(--line);margin:0 auto}
      `}</style>
      <div className="main">
        <div className="c">
          <div className="row"><h3 style={{ margin: 0, flex: 1 }}>Hierarchy</h3>
            <select value={cv} onChange={(e) => setCv(e.target.value)} title="Centre view (filter only)"><option value="All">All centres</option>{(centers || []).map((c) => <option key={c}>{c}</option>)}</select>
            <button className="g" onClick={() => setOpen(Object.fromEntries(allTl.map((t) => ["tl:" + t.tl + t.agents.length, true])))}>Expand all</button>
            <button className="g" onClick={() => setOpen({})}>Collapse all</button>
            <button className="g" onClick={() => setEdit((v) => !v)}>{edit ? "Hide names editor" : "Edit names"}</button></div>
          <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Centre Head, Quality Manager, Centre, Quality Auditor, Trainer, Team Leader, Agents. Current assignments only. Filter only, not access restrictions.</div>
          {heads.length > 0 && <div style={{ marginTop: 10 }}>
            <div className="hr">Centre heads (outside the quality chain)</div>
            <div className="hrow">{heads.map((h, i) => <Node key={i} role={"Centre Head" + (h.center ? " - " + h.center : "")} name={h.name} email={h.email} warn tone="cn" />)}</div></div>}
          <div className="htop" style={{ marginTop: 10 }}>
            <Node role="Quality Manager" name={org.qm.name} email={org.qm.email} warn tone="cn" />
            <div className="hdown" />
          </div>
          {!heads.length && !org.qm.name && <p className="muted">Add the Centre Heads, Quality Manager and Trainers with "Edit names".</p>}
        </div>
        {edit && <OrgSettings S={S} />}
        <div className="hscroll">
          <div className="hcols" style={{ gridTemplateColumns: `repeat(${Math.max(cols.length, 1)}, minmax(250px, 1fr))` }}>
            {cols.map(({ c, trs, byTr, noTr, qa, auto, total }) => (
              <div className="hcolw" key={c}>
                <Node role="Centre" name={c} tone="cn" extra={<div className="hem">{total} active agents</div>} />
                <div className="hnest">
                  {qa.length ? qa.map((a) => <Node key={a.name} role="Quality Auditor" name={a.name} email={a.email} tone="qa" hint={auto ? "From audit history" : ""} />)
                    : <Node role="Quality Auditor" name="" tone="qa empty" hint="Pick a centre for each auditor in Edit names" />}
                  <div className="hnest">
                    {trs.map((t, i) => (
                      <div key={i}>
                        <Node role="Trainer" name={t.name} email={t.email} warn tone="tr" />
                        <div className="hnest">{byTr[i].map((x) => <Tl key={x.tl} name={x.tl} email={x.tlEmail} agents={x.agents} open={open} setOpen={setOpen} />)}</div>
                      </div>))}
                    {!trs.length && <Node role="Trainer" name="" tone="tr empty" hint="Add in Edit names" />}
                    {noTr.length > 0 && <div>{trs.length > 0 && <div className="hr" style={{ marginTop: 10 }}>No trainer matched</div>}
                      <div className="hnest">{noTr.map((x) => <Tl key={x.tl} name={x.tl} email={x.tlEmail} agents={x.agents} open={open} setOpen={setOpen} />)}</div></div>}
                  </div>
                </div>
              </div>))}
          </div>
        </div>
      </div>
    </Gate>
  );
}
