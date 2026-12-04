"use client";
import { useMemo, useState } from "react";
import { useStore } from "../components/data";
import { Gate, AdminNav } from "../components/ui";
import OrgSettings, { orgOf } from "../components/OrgSettings";

const low = (s) => String(s || "").trim().toLowerCase();

function Node({ role, name, email, extra, children, tone }) {
  return (
    <div className={"hn " + (tone || "")}>
      <div className="hr">{role}</div>
      <div className="hnm">{name || <span className="muted">Not set</span>}</div>
      {email ? <div className="hem">{email}</div> : null}
      {extra}
      {children}
    </div>
  );
}

function Tl({ name, agents, open, setOpen }) {
  const act = agents.filter((a) => a.active !== false);
  const k = "tl:" + name + agents.length;
  return (
    <Node role="Team Leader" name={name} tone="tl" extra={
      <button className="g hb" onClick={() => setOpen((o) => ({ ...o, [k]: !o[k] }))}>{open[k] ? "▾" : "▸"} {act.length} agent{act.length === 1 ? "" : "s"}</button>}>
      {open[k] && <ul className="hl">{act.map((a) => <li key={a.name}>{a.name}</li>)}{!act.length && <li className="muted">No active agents</li>}</ul>}
    </Node>
  );
}

export default function HierarchyPage() {
  const S = useStore("full");
  const { amap, centers, mcfg, auditors } = S;
  const org = orgOf(mcfg);
  const [open, setOpen] = useState({}), [edit, setEdit] = useState(false);

  const cols = useMemo(() => (centers || []).map((c) => {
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
      (ti >= 0 ? byTr[ti] : noTr).push({ tl, agents: mine });
    });
    const qa = (auditors || []).filter((a) => org.qa[a] === c);
    return { c, trs, byTr, noTr, qa, total: ag.filter((a) => a.active !== false).length };
  }), [amap, centers, auditors, mcfg]);

  const heads = org.heads;
  return (
    <Gate S={S} title="Hierarchy">
      <AdminNav active="/hierarchy" S={S} sub="Hierarchy" />
      <style>{`
        .hn{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:9px 12px;margin:8px 0;min-width:170px}
        .hn.tl{border-color:rgba(120,90,255,.45)}.hn.cn{background:var(--soft)}
        .hr{font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--mute)}
        .hnm{font-weight:700;margin-top:2px}.hem{font-size:11px;color:var(--mute);word-break:break-all}
        .hb{margin-top:6px;padding:2px 8px;font-size:12px}
        .hl{margin:6px 0 0;padding-left:16px;font-size:13px}
        .hcols{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:16px;align-items:start}
        .hcol{border-top:2px solid var(--line);padding-top:6px}
        .hnest{margin-left:14px;border-left:2px solid var(--line);padding-left:12px}
        .hrow{display:flex;gap:10px;flex-wrap:wrap}
        .hcen{display:flex;flex-direction:column;align-items:center}
      `}</style>
      <div className="main">
        <div className="c">
          <div className="row"><h3 style={{ margin: 0, flex: 1 }}>Hierarchy</h3>
            <button className="g" onClick={() => setOpen(Object.fromEntries(cols.flatMap((x) => [...x.noTr, ...Object.values(x.byTr).flat()]).map((t) => ["tl:" + t.tl + t.agents.length, true])))}>Expand all</button>
            <button className="g" onClick={() => setOpen({})}>Collapse all</button>
            <button className="g" onClick={() => setEdit((v) => !v)}>{edit ? "Hide names editor" : "Edit names"}</button></div>
          <div className="hcen" style={{ marginTop: 10 }}>
            {heads.length > 0 && <div className="hrow" style={{ justifyContent: "center" }}>{heads.map((h, i) => <Node key={i} role={"Centre Head" + (h.center ? " - " + h.center : "")} name={h.name} email={h.email} tone="cn" />)}</div>}
            <Node role="Quality Manager" name={org.qm.name} email={org.qm.email} tone="cn" />
          </div>
          {!heads.length && !org.qm.name && <p className="muted">Add the Centre Heads, Quality Manager, Trainers and auditor centres with "Edit names".</p>}
        </div>
        {edit && <OrgSettings S={S} />}
        <div className="hcols">
          {cols.map(({ c, trs, byTr, noTr, qa, total }) => (
            <div className="hcol" key={c}>
              <Node role="Centre" name={c} tone="cn" extra={<div className="hem">{total} active agents</div>} />
              {qa.map((a) => <Node key={a} role="Quality Auditor" name={a} />)}
              {trs.map((t, i) => (
                <div key={i}>
                  <Node role="Trainer" name={t.name} email={t.email} />
                  <div className="hnest">{byTr[i].map((x) => <Tl key={x.tl} name={x.tl} agents={x.agents} open={open} setOpen={setOpen} />)}</div>
                </div>))}
              {noTr.length > 0 && <div>{trs.length > 0 && <div className="hr" style={{ marginTop: 10 }}>No trainer matched</div>}
                <div className={trs.length ? "hnest" : ""}>{noTr.map((x) => <Tl key={x.tl} name={x.tl} agents={x.agents} open={open} setOpen={setOpen} />)}</div></div>}
            </div>))}
        </div>
      </div>
    </Gate>
  );
}
