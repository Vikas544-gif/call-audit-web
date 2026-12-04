"use client";
import { useEffect, useState } from "react";
import { useStore, avg, rd, uniq, wkLbl, mandScore, heat, pct } from "../components/data";
import { Gate, AdminNav, Stat, Grade, Combo, Drill } from "../components/ui";
import { FilterBar, useFilters } from "../components/filters";
import { infoOf } from "../../lib/filters";
import { ownerOf, notScored } from "../../lib/defaults";

const MEDAL = ["🥇", "🥈", "🥉"];

export default function CentresPage() {
  const S = useStore("full");
  const F = useFilters(S);
  const { params, amap, mcfg } = S;
  const list = F.V.list.filter((h) => !notScored(h)), nsN = F.V.list.length - F.V.list.filter((h) => !notScored(h)).length;
  const passMark = mcfg.passPct == null ? 70 : mcfg.passPct;
  const weak = mcfg.weakPct;

  useEffect(() => {
    if (!S.configured || S.locked) return;
    const t = setInterval(() => S.refresh(), 45000);
    return () => clearInterval(t);
  }, [S.configured, S.locked]);

  const centerNames = uniq([...(S.centers || []), ...list.map((h) => infoOf(amap, h).center).filter((c) => c && c !== "-")]);
  const rows = centerNames.map((c) => {
    const au = list.filter((h) => infoOf(amap, h).center === c);
    const reps = uniq(au.map((h) => h.rep));
    const pass = au.filter((h) => h.total >= passMark).length;
    const pw = params.map((p) => { const a = au.filter((h) => h.sc[p.label] && h.sc[p.label].max).map((h) => (h.sc[p.label].s / h.sc[p.label].max) * 100); return { label: p.label, v: a.length ? avg(a) : null }; }).filter((x) => x.v != null).sort((a, b) => a.v - b.v);
    const agentAvg = reps.map((r) => ({ r, v: avg(au.filter((h) => h.rep === r).map((h) => h.total)) })).sort((a, b) => b.v - a.v);
    const mnd = avg(au.map(mandScore).filter((x) => x != null));
    return {
      c, n: au.length, agents: reps.length, avg: au.length ? rd(avg(au.map((h) => h.total))) : null,
      passRate: au.length ? Math.round((pass / au.length) * 100) : null,
      mand: mnd == null ? null : Math.round(mnd),
      weakest: pw[0] || null, strongest: pw[pw.length - 1] || null,
      top: agentAvg[0] || null, bottom: agentAvg[agentAvg.length - 1] || null,
    };
  }).sort((a, b) => (b.avg || 0) - (a.avg || 0));

  const [pop, setPop] = useState(null);
  const taskMap = Object.fromEntries((S.tasks || []).map((t) => [t.id, t]));
  const allPop = (title, items, sub, extra) => setPop({ title, sub, items, extra, stats: [{ v: items.length, l: "audits" }, { v: items.length ? Math.round(avg(items.map((h) => h.total))) + "%" : "-", l: "average score" }, { v: items.filter((h) => h.total >= passMark).length, l: "pass" }, { v: items.filter((h) => h.total < passMark).length, l: "fail" }] });
  const cenPop = (c) => { const r = rows.find((x) => x.c === c); if (!r) return; setPop({ title: c, sub: r.avg != null ? `${r.agents} agents · pass rate ${r.passRate}%` : "No audits yet", items: list.filter((h) => infoOf(amap, h).center === c), stats: [{ v: r.n, l: "audits" }, { v: r.avg == null ? "-" : Math.round(r.avg) + "%", l: "average score" }, { v: r.passRate == null ? "-" : r.passRate + "%", l: "pass rate" }, { v: r.mand == null ? "-" : r.mand + "%", l: "mandatory met" }], extra: r.weakest ? <div className="dr-n"><p>Weakest: <b>{r.weakest.label}</b> ({Math.round(r.weakest.v)}%, owner {ownerOf(params, r.weakest.label)}). Strongest: <b>{r.strongest.label}</b> ({Math.round(r.strongest.v)}%).</p>{r.top && <p>Top agent: <b>{r.top.r}</b> ({Math.round(r.top.v)}%). Needs support: <b>{r.bottom.r}</b> ({Math.round(r.bottom.v)}%).</p>}</div> : null }); };
  const best = rows.find((r) => r.avg != null);
  const wkKeys = [...new Set(list.map((h) => wkLbl(h.ts)))];
  const wkRows = wkKeys.map((w) => {
    const inW = list.filter((h) => wkLbl(h.ts) === w);
    const firstTs = Math.min(...inW.map((h) => h.ts));
    return { w, t: firstTs, cells: rows.map((r) => { const a = inW.filter((h) => infoOf(amap, h).center === r.c); return a.length ? rd(avg(a.map((h) => h.total))) : null; }) };
  }).sort((a, b) => a.t - b.t);

  return (
    <Gate S={S} title="Centre-wise analysis">
      <AdminNav active="/centres" S={S} sub="Centre-wise analysis" />
      <div className="main">
        <FilterBar F={F} title="Centre-wise analysis" sub="Malad, Thane, Navi Mumbai and Pune compared side by side" />

        <div className="kgrid">
          <Stat icon="🏢" label="Centres" value={rows.filter((r) => r.n).length} sub={`of ${rows.length} configured`} onClick={() => allPop("All centres", list)} />
          <Stat icon="📋" label="Audits in view" value={list.length} sub={`pass mark ${passMark}%`} onClick={() => allPop("Audits in view", list)} />
          <Stat icon="🏆" label="Leading centre" value={best ? best.c : "-"} sub={best ? `avg ${best.avg}%` : "no audits yet"} tone="good" onClick={best ? () => cenPop(best.c) : undefined} />
          <Stat icon="📉" label="Lagging centre" value={(() => { const l = [...rows].reverse().find((r) => r.avg != null); return l ? l.c : "-"; })()} sub={(() => { const l = [...rows].reverse().find((r) => r.avg != null); return l ? `avg ${l.avg}%` : "no audits yet"; })()} tone="bad" onClick={() => { const l = [...rows].reverse().find((r) => r.avg != null); if (l) cenPop(l.c); }} />
        </div>

        <p className="muted noprint" style={{ margin: "0 0 8px" }}>Click any centre to open its details and every audit behind it.</p>
        <div className="podium">
          {rows.map((r, i) => (
            <div className={"pcard click" + (i === 0 && r.avg != null ? " first" : "")} key={r.c} onClick={() => cenPop(r.c)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") cenPop(r.c); }}>
              <div className="pcard-h"><span className="medal">{MEDAL[i] || `#${i + 1}`}</span><h3>{r.c}</h3>{r.avg != null ? <Grade v={r.avg} weak={weak} /> : <span className="muted">No audits</span>}</div>
              {r.avg != null && (
                <div className="pcard-b">
                  <div><b>{r.n}</b><span>audits</span></div>
                  <div><b>{r.agents}</b><span>agents</span></div>
                  <div><b>{r.passRate}%</b><span>pass rate</span></div>
                  <div><b>{r.mand == null ? "-" : r.mand + "%"}</b><span>mandatory met</span></div>
                </div>)}
              {r.weakest && <p className="pcard-w">Weakest: <b>{r.weakest.label}</b> ({Math.round(r.weakest.v)}%, owner {ownerOf(params, r.weakest.label)}) · Strongest: <b>{r.strongest.label}</b> ({Math.round(r.strongest.v)}%)</p>}
              {r.top && <p className="pcard-t">Top agent: <b>{r.top.r}</b> ({Math.round(r.top.v)}%) · Needs support: <b>{r.bottom.r}</b> ({Math.round(r.bottom.v)}%)</p>}
            </div>))}
        </div>

        <div className="two">
          <div className="c"><h3>Audits and average score by centre</h3><Combo data={rows.filter((r) => r.n).map((r) => ({ label: r.c, n: r.n, avg: r.avg }))} /></div>
          <div className="c">
            <h3>Week by week, centre by centre</h3>
            {!wkRows.length ? <div className="empty">No data</div> : (
              <div className="sc"><table className="t"><thead><tr><th className="l">Week</th>{rows.map((r) => <th key={r.c}>{r.c}</th>)}</tr></thead>
                <tbody>{wkRows.map((w) => (
                  <tr key={w.w}><td className="l"><b>{w.w}</b></td>{w.cells.map((v, i) => <td key={i} style={{ background: heat(v, weak), fontWeight: v == null ? 400 : 600 }}>{v == null ? "-" : pct(v)}</td>)}</tr>))}
                </tbody></table></div>)}
          </div>
        </div>

        <div className="c">
          <h3>Full comparison</h3>
          <div className="sc"><table className="t"><thead><tr><th>Rank</th><th className="l">Centre</th><th>Agents</th><th>Audits</th><th>Avg score</th><th>Pass rate</th><th>Mandatory met</th><th className="l">Weakest parameter</th><th className="l">Top agent</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={r.c} className="rowlink" onClick={() => cenPop(r.c)}>
                <td>{r.avg != null ? i + 1 : "-"}</td>
                <td className="l"><b>{r.c}</b></td>
                <td>{r.agents}</td><td>{r.n}</td>
                <td><Grade v={r.avg} weak={weak} /></td>
                <td>{r.passRate == null ? "-" : r.passRate + "%"}</td>
                <td>{r.mand == null ? "-" : r.mand + "%"}</td>
                <td className="l">{r.weakest ? `${r.weakest.label} (${Math.round(r.weakest.v)}%)` : "-"}</td>
                <td className="l">{r.top ? `${r.top.r} (${Math.round(r.top.v)}%)` : "-"}</td>
              </tr>))}
            </tbody></table></div>
        </div>
      </div>
      <Drill pop={pop} onClose={() => setPop(null)} info={(h) => infoOf(amap, h)} params={params} weakPct={weak} passMark={passMark} taskMap={taskMap} />
    </Gate>
  );
}
