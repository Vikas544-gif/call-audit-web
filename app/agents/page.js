"use client";
import { notScored } from "../../lib/defaults";
import { useEffect, useState } from "react";
import { useStore, avg, rd, uniq, pct } from "../components/data";
import { Gate, AdminNav, Stat, Spark, PassPill, Grade, HBars, Drill } from "../components/ui";
import { FilterBar, useFilters } from "../components/filters";
import { infoOf } from "../../lib/filters";
import { openAuditMail, WHO } from "../../lib/mailto";

const dayOf = (ts) => new Date(ts).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });

export default function AgentsPage() {
  const S = useStore("full");
  const F = useFilters(S);
  const { amap, mcfg } = S;
  const list = F.V.list.filter((h) => !notScored(h)), nsN = F.V.list.length - F.V.list.filter((h) => !notScored(h)).length;
  const passMark = mcfg.passPct == null ? 70 : mcfg.passPct;
  const weak = mcfg.weakPct;

  useEffect(() => {
    if (!S.configured || S.locked) return;
    const t = setInterval(() => S.refresh(), 45000);
    return () => clearInterval(t);
  }, [S.configured, S.locked]);

  const rows = uniq(list.map((h) => h.rep)).map((a) => {
    const au = list.filter((h) => h.rep === a).sort((x, y) => x.ts - y.ts);
    const i = infoOf(amap, au[au.length - 1]);
    const pass = au.filter((h) => h.total >= passMark).length;
    const lastTwo = au.slice(-2);
    const objT = au.reduce((x, h) => x + (h.objections || []).length, 0);
    const objH = au.reduce((x, h) => x + (h.objections || []).filter((o) => o && o.handled).length, 0);
    return {
      a, info: i, lastAudit: au[au.length - 1], center: i.center, tl: i.tl, active: i.active, n: au.length,
      objT, objPct: objT ? Math.round((objH / objT) * 100) : null,
      avg: rd(avg(au.map((h) => h.total)) || 0),
      pass, fail: au.length - pass,
      best: Math.max(...au.map((h) => h.total)),
      delta: lastTwo.length === 2 ? lastTwo[1].total - lastTwo[0].total : null,
      last: au[au.length - 1].ts,
      spark: au.slice(-8).map((h) => ({ label: dayOf(h.ts), v: h.total })),
    };
  }).sort((x, y) => ((y.avg >= passMark) - (x.avg >= passMark)) || y.avg - x.avg);

  const teamAvg = list.length ? rd(avg(list.map((h) => h.total))) : 0;
  const totPass = rows.reduce((x, r) => x + r.pass, 0);
  const improved = rows.filter((r) => r.delta != null && r.delta > 0).sort((a, b) => b.delta - a.delta);
  const top5 = rows.filter((r) => r.avg >= passMark).slice(0, 5).map((r) => ({ label: r.a, v: Math.round(r.avg) }));
  const bottom5 = [...rows].sort((a, b) => a.avg - b.avg).slice(0, 5).map((r) => ({ label: r.a, v: Math.round(r.avg) }));

  const openAgent = (name) => { F.apply({ fa: [name] }); window.location.href = "/history"; };
  const [pop, setPop] = useState(null);
  const taskMap = Object.fromEntries((S.tasks || []).map((t) => [t.id, t]));
  const agentPop = (name) => { const r = rows.find((x) => x.a === name); if (!r) return; setPop({ title: name, sub: `${r.center || "-"} · TL ${r.tl || "-"}`, hist: name, items: list.filter((h) => h.rep === name), stats: [{ v: r.n, l: "audits" }, { v: Math.round(r.avg) + "%", l: "average score" }, { v: r.pass, l: "pass" }, { v: r.fail, l: "fail" }] }); };
  const allPop = (title, items, sub) => setPop({ title, sub, items, stats: [{ v: items.length, l: "audits" }, { v: items.length ? Math.round(avg(items.map((h) => h.total))) + "%" : "-", l: "average score" }, { v: items.filter((h) => h.total >= passMark).length, l: "pass" }, { v: items.filter((h) => h.total < passMark).length, l: "fail" }] });

  return (
    <Gate S={S} title="Agent performance">
      <AdminNav active="/agents" S={S} sub="Agent performance" />
      <div className="main">
        <FilterBar F={F} title="Agent performance" sub="Audit count, average score, pass/fail and trend for every agent" />

        <div className="kgrid">
          <Stat icon="👥" label="Agents audited" value={rows.length} sub={`${rows.filter((r) => r.active).length} active`} onClick={() => allPop("All audits in view", list, `${rows.length} agents`)} />
          <Stat icon="📊" label="Team average" value={list.length ? Math.round(teamAvg) + "%" : "-"} sub={`${list.length} audits in view`} onClick={() => allPop("Team average", list)} />
          <Stat icon="✅" label="Pass rate" value={list.length ? Math.round((totPass / list.length) * 100) + "%" : "-"} sub={`pass mark ${passMark}%`} tone="good" onClick={() => allPop("Pass rate", list, `pass mark ${passMark}%`)} />
          <Stat icon="📈" label="Most improved" value={improved.length ? improved[0].a.split(" ")[0] : "-"} sub={improved.length ? `+${improved[0].delta} pts on the last call` : "needs 2+ audits"} tone="up" onClick={improved.length ? () => agentPop(improved[0].a) : undefined} />
        </div>

        <div className="cols">
          <div className="c"><h3>Top 5 agents <span className="muted" style={{ fontSize: 12, fontWeight: 400 }}>(only {passMark}%+ scorers get a position)</span></h3>{top5.length ? <HBars data={top5} onPick={(d) => agentPop(d.label)} /> : <div className="empty">No one has scored above {passMark}% yet.</div>}</div>
          <div className="c"><h3>Needs attention (bottom 5)</h3><HBars data={bottom5} onPick={(d) => agentPop(d.label)} /></div>
        </div>

        <div className="c" style={{ marginTop: 16 }}>
          <h3>All agents <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>click a row to see every call of that agent</span></h3>
          {!rows.length ? <div className="empty">No audits match these filters.</div> : (
            <div className="sc"><table className="t"><thead><tr><th>#</th><th className="l">Agent</th><th className="l">Centre</th><th className="l">TL</th><th>Audits</th><th>Avg score</th><th>Best</th><th>Pass</th><th>Fail</th><th>Pass rate</th><th title="Share of the customer objections this agent handled">Objections handled</th><th>Last audit</th><th>Change</th><th>Recent scores</th><th className="noprint">Mail</th></tr></thead>
              <tbody>{rows.map((r, i) => (
                <tr key={r.a} className="rowlink" onClick={() => agentPop(r.a)}>
                  <td>{r.avg >= passMark ? i + 1 : <span className="muted" title={"Below the " + passMark + "% pass mark: no position"}>-</span>}</td>
                  <td className="l"><b>{r.a}</b> {!r.active && <span className="tag off1" style={{ marginLeft: 6, fontSize: 11 }}>Inactive</span>}</td>
                  <td className="l">{r.center}</td>
                  <td className="l">{r.tl || "-"}</td>
                  <td>{r.n}</td>
                  <td><Grade v={r.avg} weak={weak} /></td>
                  <td>{r.best}%</td>
                  <td><span className="tag on1">{r.pass}</span></td>
                  <td><span className="tag bad">{r.fail}</span></td>
                  <td><PassPill pass={r.pass} fail={r.fail} /></td>
                  <td>{r.objPct == null ? <span className="muted">-</span> : <span style={{ fontWeight: 600, color: r.objPct >= 60 ? "var(--good)" : "var(--bad)" }}>{r.objPct}%</span>} <span className="muted" style={{ fontSize: 11 }}>{r.objT ? `(${r.objT})` : ""}</span></td>
                  <td>{dayOf(r.last)}</td>
                  <td>{r.delta == null ? <span className="muted">-</span> : <span style={{ color: r.delta > 0 ? "var(--good)" : r.delta < 0 ? "var(--bad)" : "var(--mute)", fontWeight: 600 }}>{r.delta > 0 ? "▲" : r.delta < 0 ? "▼" : "–"} {Math.abs(r.delta)}</span>}</td>
                  <td><Spark data={r.spark} weak={weak} /></td>
                  <td className="noprint" onClick={(e) => e.stopPropagation()}><select className="mailsel" value="" title="Opens your mail app with this agent's last audit" onChange={(e) => { const w = e.target.value; if (w) openAuditMail(r.lastAudit, r.info, w); }}><option value="">Mail...</option>{["agent", "trainer", "tl"].map((w) => <option key={w} value={w}>{WHO[w]}</option>)}</select></td>
                </tr>))}
              </tbody></table></div>)}
        </div>
        <p className="muted noprint" style={{ marginTop: 4 }}>Agent-wise parameter breakdown stays on the <a href="/dashboard" style={{ fontWeight: 600 }}>Dashboard</a>; individual calls and recordings are under <a href="/calls" style={{ fontWeight: 600 }}>Audited calls</a>.</p>
      </div>
      <Drill pop={pop} onClose={() => setPop(null)} info={(h) => infoOf(amap, h)} params={S.params} weakPct={weak} passMark={passMark} taskMap={taskMap} onHistory={(n) => openAgent(n)} />
    </Gate>
  );
}

