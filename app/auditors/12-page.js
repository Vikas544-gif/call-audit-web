"use client";
import { useEffect } from "react";
import { useStore, avg, rd, wkLbl } from "../components/data";
import { Gate, AdminNav, Stat, Spark, PassPill, Grade, Combo, Donut } from "../components/ui";
import { FilterBar, useFilters } from "../components/filters";

const dayOf = (ts) => new Date(ts).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });

export default function AuditorsPage() {
  const S = useStore("full");
  const F = useFilters(S);
  const list = F.V.list;
  const passMark = S.mcfg.passPct == null ? 70 : S.mcfg.passPct;
  const weak = S.mcfg.weakPct;

  useEffect(() => {
    if (!S.configured || S.locked) return;
    const t = setInterval(() => S.refresh(), 45000);
    return () => clearInterval(t);
  }, [S.configured, S.locked]);

  const nameOf = (h) => (h.auditor || "").trim();
  const names = [...new Set(list.map(nameOf))];
  const rows = names.map((nm) => {
    const au = list.filter((h) => nameOf(h) === nm).sort((a, b) => a.ts - b.ts);
    const pass = au.filter((h) => h.total >= passMark).length;
    const wks = {};
    au.forEach((h) => { const k = wkLbl(h.ts); (wks[k] = wks[k] || []).push(h.total); });
    return {
      name: nm || "Not recorded", missing: !nm, n: au.length, avg: rd(avg(au.map((h) => h.total)) || 0),
      pass, fail: au.length - pass,
      best: Math.max(...au.map((h) => h.total)), worst: Math.min(...au.map((h) => h.total)),
      last: au[au.length - 1].ts,
      spark: Object.keys(wks).map((k) => ({ label: k, v: avg(wks[k]) })),
    };
  }).sort((a, b) => b.n - a.n);

  const known = rows.filter((r) => !r.missing);
  const totPass = rows.reduce((x, r) => x + r.pass, 0);
  const combo = [...rows].sort((a, b) => b.avg - a.avg).map((r) => ({ label: r.missing ? "No auditor" : r.name.split(" ")[0], n: r.n, avg: r.avg }));

  return (
    <Gate S={S} title="Auditor performance">
      <AdminNav active="/auditors" S={S} sub="Auditor performance" />
      <div className="main">
        <FilterBar F={F} title="Auditor performance" sub="Total audits, average QA score and pass/fail for every auditor" />

        <div className="kgrid">
          <Stat icon="🎧" label="Auditors" value={known.length || "-"} sub={rows.some((r) => r.missing) ? "older audits have no auditor name" : "with audits in view"} />
          <Stat icon="📋" label="Audits in view" value={list.length} sub={"pass mark " + passMark + "%"} />
          <Stat icon="✅" label="Overall pass rate" value={list.length ? Math.round((totPass / list.length) * 100) + "%" : "-"} sub={`${totPass} pass, ${list.length - totPass} fail`} tone="good" />
          <Stat icon="🏆" label="Most active auditor" value={known.length ? known[0].name.split(" ")[0] : "-"} sub={known.length ? `${known[0].n} audits, avg ${known[0].avg}%` : "no audits yet"} />
        </div>

        {rows.some((r) => r.missing) && <div className="warnbar">Audits done before the Auditor field was added show as "Not recorded". New audits carry the auditor's name.</div>}

        <div className="two">
          <div className="c">
            <h3>Auditor leaderboard</h3>
            {!rows.length ? <div className="empty">No audits match these filters.</div> : (
              <div className="sc"><table className="t"><thead><tr><th>#</th><th className="l">Auditor</th><th>Audits</th><th>Avg QA score</th><th>Pass</th><th>Fail</th><th>Pass rate</th><th>Best</th><th>Worst</th><th>Last audit</th><th>Weekly trend</th></tr></thead>
                <tbody>{rows.map((r, i) => (
                  <tr key={r.name}>
                    <td>{i + 1}</td>
                    <td className="l"><b>{r.name}</b></td>
                    <td>{r.n}</td>
                    <td><Grade v={r.avg} weak={weak} /></td>
                    <td><span className="tag on1">{r.pass}</span></td>
                    <td><span className="tag bad">{r.fail}</span></td>
                    <td><PassPill pass={r.pass} fail={r.fail} /></td>
                    <td>{r.best}%</td><td>{r.worst}%</td>
                    <td>{dayOf(r.last)}</td>
                    <td><Spark data={r.spark} weak={weak} /></td>
                  </tr>))}
                </tbody></table></div>)}
          </div>
          <div>
            <div className="c"><h3>Audits per auditor</h3><Donut data={rows.map((r) => ({ label: r.name, n: r.n }))} /></div>
            <div className="c" style={{ marginTop: 16 }}><h3>Score vs workload</h3><Combo data={combo} /></div>
          </div>
        </div>
      </div>
    </Gate>
  );
}
