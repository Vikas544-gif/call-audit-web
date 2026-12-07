"use client";
import { useEffect, useState } from "react";
import { useStore, dl, colr, heat, rd, avg, uniq, wkLbl, pct, TENURES } from "../components/data";
import { Gate, AdminNav, Combo, MixBar, Drill, Modal } from "../components/ui";
import { FilterBar, useFilters } from "../components/filters";
import { infoOf } from "../../lib/filters";
import { weakParams, ownerOf, notScored, bodN, DEFAULT_OBJS } from "../../lib/defaults";

const shortWk = (l) => String(l).replace(/^Week\s*/i, "W").replace(/\s+/, " ");

export default function DashboardPage() {
  const S = useStore("full");
  const F = useFilters(S);
  const { params, amap, mcfg, tasks } = S;
  const list = F.V.list.filter((h) => !notScored(h)), nsN = F.V.list.length - F.V.list.filter((h) => !notScored(h)).length, weak = mcfg.weakPct;

  useEffect(() => {
    if (!S.configured || S.locked) return;
    const t = setInterval(() => S.refresh(), 45000);
    return () => clearInterval(t);
  }, [S.configured, S.locked]);

  const info = (h) => infoOf(amap, h);
  const weakOf = (h) => weakParams(h, params, weak);
  const rows = uniq(list.map((h) => h.rep)).map((a) => {
    const au = list.filter((h) => h.rep === a).sort((x, y) => y.ts - x.ts), i = info(au[0]);
    return { a, center: i.center, tl: i.tl, active: i.active, n: au.length, tot: Math.round(avg(au.map((h) => h.total))), delta: au[1] ? au[0].total - au[1].total : null, cells: params.map((p) => avg(au.filter((h) => h.sc[p.label] && h.sc[p.label].max).map((h) => h.sc[p.label].s / h.sc[p.label].max))) };
  }).sort((x, y) => (x.center + x.tl + x.a).localeCompare(y.center + y.tl + y.a));
  const colAvg = params.map((_, i) => avg(rows.map((r) => r.cells[i]).filter((x) => x != null)));
  const avgAll = list.length ? rd(avg(list.map((h) => h.total))) : 0;
  const grp = (key) => uniq(rows.map((r) => r[key])).map((g) => { const rr = rows.filter((r) => r[key] === g); return { g, agents: rr.length, n: rr.reduce((x, r) => x + r.n, 0), tot: Math.round(avg(rr.map((r) => r.tot))) }; });
  const by = (key, cmp) => { const g = {}; list.forEach((h) => { const k = key(h) || "-"; (g[k] = g[k] || []).push(h); }); return Object.keys(g).map((k) => ({ label: k, n: g[k].length, avg: rd(avg(g[k].map((h) => h.total))), t: Math.min(...g[k].map((h) => h.ts || 0)) })).sort(cmp || ((a, b) => a.label.localeCompare(b.label))); };
  const ti = (l) => { const i = TENURES.indexOf(l); return i < 0 ? 99 : i; };
  const wkData = by((h) => wkLbl(h.ts), (a, b) => a.t - b.t), tlData = by((h) => info(h).tl), tnData = by((h) => info(h).tenure, (a, b) => ti(a.label) - ti(b.label));
  const stData = by((h) => h.cstatus), ctData = by((h) => h.type), srcData = by((h) => h.src || "Not marked"), sgData = by((h) => h.strategy), imData = by((h) => h.cmp && h.cmp.status);
  // group objections: exact catalog lines stay as-is; free-text lines from old audits are matched
  // to the catalog by word overlap (with synonym and boilerplate normalization), the rest merge with look-alikes
  const normT = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const STOPW = new Set(("i m the a an to is am are was were me my not no in on of and or do does can could will would have has had it this that for you your about be been so if but at by he she we they them his her customer client prospect investor mentioned asks asked wanted wants want felt feel feels raised raise says said say told tell currently right now due just also really very much more most some any what how many too early plan plans option options only whether if when why which get give let has").split(" "));
  const SYN = { fees: "fee", charge: "fee", charges: "fee", cost: "fee", price: "fee", pricing: "fee", prices: "fee", guarantee: "guarantee", guaranteed: "guarantee", assured: "guarantee", assurance: "guarantee", fraud: "fraud", frauds: "fraud", scam: "fraud", scams: "fraud", fake: "fraud", duplicate: "fraud", genuine: "trust", genuineness: "trust", trust: "trust", credible: "trust", credibility: "trust", sebi: "sebi", registered: "sebi", registration: "sebi", fund: "funds", funds: "funds", capital: "funds", money: "funds", lumpsum: "funds", lump: "funds", installment: "installment", installments: "installment", emi: "installment", market: "market", markets: "market", crash: "market", recession: "market", volatile: "market", volatility: "market", demo: "demo", trial: "demo", website: "website", site: "website", returns: "returns", return: "returns", profit: "returns", profits: "returns", busy: "busy", later: "later", postpone: "later", loss: "loss", losses: "loss", losing: "loss", lost: "loss", documents: "docs", document: "docs", agreement: "docs", writing: "docs", papers: "docs", paperwork: "docs", cancel: "cancel", cancellation: "cancel", refund: "refund", stocks: "stocks", stock: "stocks", shares: "stocks", equity: "stocks", equities: "stocks", tips: "tips", trades: "trades", trading: "trading", research: "research", review: "review", check: "review", verify: "review", compounding: "compounding", dividend: "dividend", bonus: "bonus", inflation: "inflation", ipo: "ipo", bitcoin: "crypto", cryptocurrency: "crypto", crypto: "crypto", broker: "broker", brokers: "broker", pay: "pay", paying: "pay", payment: "pay", payments: "pay", paid: "pay", high: "high", higher: "high", expensive: "high" };
  const toks = (s) => new Set(normT(s).split(" ").filter((w) => w && !STOPW.has(w)).map((w) => SYN[w] || w));
  const sim = (A, B) => { if (!A.size || !B.size) return 0; let i = 0; A.forEach((t) => { if (B.has(t)) i++; }); return i / (A.size + B.size - i); };
  const catLines = String(mcfg.objs == null ? DEFAULT_OBJS : mcfg.objs).split("\n").map((x) => x.trim()).filter(Boolean);
  const catToks = catLines.map((c) => toks(c));
  const objGroups = [];
  list.forEach((h) => (h.objections || []).forEach((o) => {
    const cat = String((o && o.catalog) || "").trim();
    const raw = String(cat || (o && o.objection) || "").trim();
    if (!raw) return;
    let label;
    if (cat) label = catLines.find((c) => normT(c) === normT(cat)) || cat;
    else {
      const tk = toks(raw);
      let best = -1, bestS = 0;
      catToks.forEach((ct, i) => { const s = sim(tk, ct); if (s > bestS) { bestS = s; best = i; } });
      if (bestS >= 0.33) label = catLines[best];
      else {
        const g = objGroups.find((g2) => !g2.cat && sim(toks(g2.label), tk) >= 0.34);
        label = g ? g.label : raw;
      }
    }
    let grp = objGroups.find((g2) => g2.label === label);
    if (!grp) { grp = { label, cat: !!cat || catLines.some((c) => c === label), n: 0, h: 0, agents: {} }; objGroups.push(grp); }
    grp.n++; if (o.handled) grp.h++;
    const a = h.rep || "-";
    const ag = grp.agents[a] = grp.agents[a] || { n: 0, h: 0, list: [] };
    ag.n++; if (o.handled) ag.h++;
    if (!ag.list.includes(h)) ag.list.push(h);
  }));
  const pctTier = (p) => (p >= 70 ? "on1" : p >= 40 ? "warn1" : "bad");
  const pctColor = (p) => (p >= 70 ? "var(--good)" : p >= 40 ? "var(--warn)" : "var(--bad)");
  const objData = objGroups.sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).map((g) => ({ label: g.label, n: g.n, pct: g.n ? Math.round((g.h / g.n) * 100) : 0, agents: Object.entries(g.agents).map(([a, x]) => ({ a, n: x.n, h: x.h, pct: x.n ? Math.round((x.h / x.n) * 100) : 0, list: x.list })).sort((x, y) => y.n - x.n || x.a.localeCompare(y.a)) }));
  const objTot = { n: objGroups.reduce((x, g) => x + g.n, 0), groups: objGroups.length, pct: (() => { const n = objGroups.reduce((x, g) => x + g.n, 0), h = objGroups.reduce((x, g) => x + g.h, 0); return n ? Math.round((h / n) * 100) : 0; })() };
  const pw = params.map((p) => { const a = list.filter((h) => h.sc[p.label] && h.sc[p.label].max).map((h) => (h.sc[p.label].s / h.sc[p.label].max) * 100); return { label: p.label, v: a.length ? Math.round(avg(a)) : null }; }).filter((x) => x.v != null).sort((a, b) => a.v - b.v);
  const bodTot = list.reduce((x, h) => x + bodN(h), 0), bodAud = list.filter((h) => bodN(h) > 0);
  const ownCount = { Trainer: 0, TL: 0 }; let needF = 0;
  list.forEach((h) => { const w = weakOf(h); if (w.length) needF++; w.forEach((x) => { ownCount[x.owner]++; }); });
  const listTs = new Set(list.map((h) => h.ts));
  const lt = tasks.filter((t) => listTs.has(t.auditTs));
  const pending = lt.filter((t) => t.status !== "Submitted").length;
  const pulse = wkData.slice(-8);
  const wkDelta = wkData.length >= 2 ? Math.round(wkData[wkData.length - 1].avg - wkData[wkData.length - 2].avg) : null;
  const board = uniq(rows.map((r) => r.center)).map((c) => ({ center: c, tls: uniq(rows.filter((r) => r.center === c).map((r) => r.tl)).map((t) => ({ tl: t, agents: rows.filter((r) => r.center === c && r.tl === t).sort((a, b) => a.tot - b.tot) })) }));
  const openAgent = (name) => { F.apply({ fa: [name] }); window.location.href = "/calls"; };
  const passMark = mcfg.passPct == null ? 70 : mcfg.passPct;
  const [pop, setPop] = useState(null), [ad, setAd] = useState(null), [objX, setObjX] = useState(null), [objAll, setObjAll] = useState(false);
  const dayT = (ts) => new Date(ts).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) + ", " + new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const openCall = (h) => { F.apply({ fa: [h.rep] }); window.location.href = "/calls?ts=" + h.ts; };
  // one agent: the last call and, for every parameter, how it scored on that call against the agent's average
  const agentDetail = (name) => {
    const au = list.filter((h) => h.rep === name).sort((x, y) => y.ts - x.ts); if (!au.length) return null;
    const last = au[0], prev = au[1] || null, r = rows.find((x) => x.a === name);
    const pc = (h, l) => (h.sc[l] && h.sc[l].max ? (h.sc[l].s / h.sc[l].max) * 100 : null);
    const ps = params.map((p, i) => { const now = pc(last, p.label), av = r && r.cells[i] != null ? r.cells[i] * 100 : null, bod = last.sc[p.label] && last.sc[p.label].na; return { label: p.label, max: p.max, now, av, bod, d: now != null && av != null ? Math.round(now - av) : null }; }).sort((a, b) => (a.now == null ? 999 : a.now) - (b.now == null ? 999 : b.now));
    return { name, au, last, prev, r, ps };
  };
  const taskMap = Object.fromEntries((S.tasks || []).map((t) => [t.id, t]));
  const allPop = (title, items, sub, extra) => setPop({ title, sub, items, extra, stats: [{ v: items.length, l: "audits" }, { v: items.length ? Math.round(avg(items.map((h) => h.total))) + "%" : "-", l: "average score" }, { v: items.filter((h) => h.total >= passMark).length, l: "pass" }, { v: items.filter((h) => h.total < passMark).length, l: "fail" }] });
  const agentPop = (name) => { const au = list.filter((h) => h.rep === name), i = info(au[0] || {}); allPop(name, au, `${i.center || "-"} · TL ${i.tl || "-"}`); };
  const paramPop = (label) => allPop(label + ": calls that scored weak", list.filter((h) => h.sc[label] && (h.sc[label].s / h.sc[label].max) * 100 < weak), `Below the ${weak}% weak limit`);
  const ownerPop = (o) => allPop("Weak parameters for " + (o === "TL" ? "team leaders" : "the Trainer"), list.filter((h) => weakOf(h).some((x) => x.owner === o)));

  return (
    <Gate S={S} title="Dashboard">
      <AdminNav active="/dashboard" S={S} sub="Dashboard" />
      <div className="main">
        <FilterBar F={F} title="Dashboard" sub="How calls are scoring across centers, team leaders and agents" />

        <section className="hero" aria-label="Summary">
          <div>
            <span className="hero-k">Average quality score</span>
            <div className="hero-n">{list.length ? Math.round(avgAll) : "-"}{list.length ? <small>%</small> : null}</div>
            {wkDelta != null && <span className={"hero-d " + (wkDelta >= 0 ? "up" : "dn")}>{wkDelta >= 0 ? "▲" : "▼"} {Math.abs(wkDelta)} points vs the previous week</span>}
            {pw.length > 0 && <p className="hero-s">Weakest parameter is {pw[0].label} at {pw[0].v}%. Strongest is {pw[pw.length - 1].label} at {pw[pw.length - 1].v}%.</p>}
          </div>
          <div className="hero-pulse" role="img" aria-label="Average score by week">
            {pulse.length ? pulse.map((p, i) => { const d = i > 0 ? Math.round(p.avg - pulse[i - 1].avg) : null; return (
              <div key={p.label} className="pb"><b>{Math.round(p.avg)}%</b><i style={{ height: Math.max(6, Math.round(p.avg * 1.45)) }} /><span className="pbn">{p.n} audit{p.n === 1 ? "" : "s"}</span>{d != null && <em className={"pbd " + (d >= 0 ? "up" : "dn")} title={"Average score vs the previous week: " + (d >= 0 ? "+" : "-") + Math.abs(d) + " points"}>{d >= 0 ? "▲" : "▼"} {Math.abs(d)}</em>}<span>{shortWk(p.label)}</span></div>); }) : <span style={{ opacity: 0.75, fontSize: 14 }}>No weekly data yet</span>}
          </div>
          <div className="hero-stats">
            <div className="click" onClick={() => allPop("All audits in view", list)}><b>{list.length}</b><span>Audits{nsN > 0 ? ` (+${nsN} not scored)` : ""}</span></div>
            <div className="click" onClick={() => allPop("Audits with BOD (benefit of doubt)", bodAud)}><b>{bodTot}</b><span>BOD parameters{bodAud.length ? ` in ${bodAud.length} audit${bodAud.length === 1 ? "" : "s"}` : ""}</span></div>
            <div className="click" onClick={() => allPop("Audits needing follow-up", list.filter((h) => weakOf(h).length))}><b>{needF}</b><span>Audits needing follow-up</span></div>
            <div><b>{pending}</b><span>Follow-ups pending</span></div>
          </div>
        </section>

        <div className="qlinks noprint">
          <a href="/agents" className="qlink"><span>👥</span><div><b>Agent performance</b><small>Audit count, average score, pass/fail per agent</small></div><em>→</em></a>
          <a href="/auditors" className="qlink"><span>🎧</span><div><b>Auditor performance</b><small>Who audits, how much, and how they score</small></div><em>→</em></a>
          <a href="/centres" className="qlink"><span>🏢</span><div><b>Centre-wise analysis</b><small>Malad, Thane, Navi Mumbai, Pune compared</small></div><em>→</em></a>
          <a href="/history" className="qlink"><span>🗂</span><div><b>Audit history & export</b><small>Full history, Excel and PDF reports</small></div><em>→</em></a>
        </div>

        <div className="two">
          <div className="c">
            <div className="row" style={{ marginBottom: 4 }}><h3 style={{ margin: 0, flex: 1 }}>Where calls lose points</h3><span className="muted" style={{ fontSize: 13 }}>Weakest first. The line is the weak limit ({weak}%).</span></div>
            {!pw.length && <div className="empty">No data</div>}
            <div className="prm">{pw.map((p) => <div key={p.label} className="prm-r click" onClick={() => paramPop(p.label)}><span className="prm-l">{p.label}<em>{ownerOf(params, p.label) === "Trainer" ? "Trainer" : "TL"}</em></span><div className="prm-b"><i className={p.v < weak ? "bad" : p.v >= 80 ? "good" : ""} style={{ width: p.v + "%" }} /><u style={{ left: weak + "%" }} /></div><b>{p.v}%</b></div>)}</div>
          </div>
          <div className="c">
            <h3>Who must act</h3>
            <div className="act"><div className="click" onClick={() => ownerPop("TL")}><b>{ownCount.TL}</b><span>weak parameters for the team leaders</span></div><div className="click" onClick={() => ownerPop("Trainer")}><b>{ownCount.Trainer}</b><span>weak parameters for the Trainer</span></div></div>
            <p className="muted" style={{ margin: "10px 0 0", fontSize: 14 }}>{pending} follow-up{pending === 1 ? "" : "s"} waiting, {lt.length - pending} done. <a href="/followups" style={{ fontWeight: 600 }}>Open follow-ups</a></p>
            <h3 style={{ marginTop: 22 }}>How calls ended</h3>
            <MixBar data={stData} />
          </div>
        </div>

        <section className="c board">
          <div className="row" style={{ marginBottom: 0 }}><h3 style={{ margin: 0, flex: 1 }}>Team board</h3><span className="muted" style={{ fontSize: 13 }}>One tile per agent, weakest first. Click a tile to open that agent's calls.</span></div>
          {!board.length && <div className="empty" style={{ marginTop: 12 }}>No audits match the filters.</div>}
          <div className="bcs">{board.map((c) => (
            <div key={c.center} className="bc"><h4>{c.center}</h4>
              {c.tls.map((t) => (
                <div key={t.tl} className="btl"><span className="btl-n">TL {t.tl || "-"}</span>
                  <div className="tiles">{t.agents.map((a) => (
                    <button key={a.a} className={"tile " + (a.tot < weak ? "bad" : a.tot >= 80 ? "good" : "")} onClick={() => agentPop(a.a)}>
                      <span className="tile-s">{a.tot}%</span><span className="tile-a">{a.a}</span>
                      <small>{a.n} audit{a.n === 1 ? "" : "s"}{a.delta != null ? (a.delta > 0 ? `, up ${a.delta}` : a.delta < 0 ? `, down ${Math.abs(a.delta)}` : ", no change") : ""}</small>
                    </button>))}
                  </div>
                </div>))}
            </div>))}</div>
        </section>

        <div className="gr4">
          <div className="ch click" onClick={(e) => { if (e.target.closest("button,a")) return; allPop(e.currentTarget.querySelector("h4").textContent, list); }}><h4>Call types</h4><MixBar data={ctData} /></div>
          <div className="ch click" onClick={(e) => { if (e.target.closest("button,a")) return; allPop(e.currentTarget.querySelector("h4").textContent, list); }}><h4>Call source (Mobile / Equeconnect)</h4><MixBar data={srcData} /></div>
          <div className="ch click" onClick={(e) => { if (e.target.closest("button,a")) return; allPop(e.currentTarget.querySelector("h4").textContent, list); }}><h4>Strategy used</h4><MixBar data={sgData} /></div>
          <div className="ch click" onClick={(e) => { if (e.target.closest("button,a")) return; allPop(e.currentTarget.querySelector("h4").textContent, list); }}><h4>Change since the last call</h4><MixBar data={imData} /></div>
          <div className="ch click obwide" onClick={(e) => { if (e.target.closest("button,a")) return; allPop("Calls with objections", list.filter((h) => (h.objections || []).length)); }}><h4>Client objections - most asked</h4>{objData.length ? <div className="oblist"><div className="obsum"><div><b>{objTot.n}</b><span>raised</span></div><div><b>{objTot.groups}</b><span>distinct</span></div><div><b style={{ color: pctColor(objTot.pct) }}>{objTot.pct}%</b><span>answered</span></div></div>{(objAll ? objData : objData.slice(0, 10)).map((d, i) => <div key={d.label}><div className={"obr click " + pctTier(d.pct) + (objX === d.label ? " open" : "")} role="button" title="Tap to see how each agent answered this objection" onClick={(e) => { e.stopPropagation(); setObjX(objX === d.label ? null : d.label); }}><span className={"rk" + (i === 0 ? " first" : i < 3 ? " top3" : "")}>{i + 1}</span><label title={d.label}>{d.label}</label><b>{d.n}</b><span className={"tag " + pctTier(d.pct)} title="Share answered well across all agents">{d.pct}%</span><span className="obx">{objX === d.label ? "\u25B2" : "\u25BC"}</span></div>{objX === d.label && <div className="obags">{d.agents.map((g) => <span key={g.a} className="obchip click" style={{ cursor: "pointer" }} title={g.a + ": answered " + g.h + " of " + g.n + " well - tap to see the calls"} onClick={(e) => { e.stopPropagation(); allPop(g.a + " - " + d.label, [...(g.list || [])].sort((p, q) => q.ts - p.ts), d.label); }}><i style={{ background: pctColor(g.pct) }} />{g.a}<b style={{ color: pctColor(g.pct) }}>{g.pct}%</b><em>{g.h}/{g.n}</em></span>)}</div>}</div>)}{objData.length > 10 && <div className="muted" style={{ fontSize: 13, marginTop: 8, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><span>{objAll ? "Showing all " + objData.length + " groups = " + objTot.n + " raised" : "Showing top 10 of " + objData.length + " groups = " + objData.slice(0, 10).reduce((x, d) => x + d.n, 0) + " of " + objTot.n + " raised"}</span><button className="g" style={{ padding: "3px 10px", fontSize: 12 }} onClick={(e) => { e.stopPropagation(); setObjAll(!objAll); }}>{objAll ? "Show top 10" : "Show all " + objData.length}</button></div>}</div> : <div className="empty">No objections captured yet. New audits tag them from the catalog.</div>}</div>
          <div className="ch click" onClick={(e) => { if (e.target.closest("button,a")) return; allPop(e.currentTarget.querySelector("h4").textContent, list); }}><h4>Follow-up status</h4><MixBar data={[{ label: "Done", n: lt.length - pending }, { label: "Pending", n: pending }].filter((x) => x.n)} /></div>
        </div>

        <div className="gr">
          <div className="ch click" onClick={(e) => { if (e.target.closest("button,a")) return; allPop(e.currentTarget.querySelector("h4").textContent, list); }}><h4>Weekly audits and average score</h4><Combo data={wkData} /></div>
          <div className="ch click" onClick={(e) => { if (e.target.closest("button,a")) return; allPop(e.currentTarget.querySelector("h4").textContent, list); }}><h4>Team leader: audits and average score</h4><Combo data={tlData} /></div>
          <div className="ch click" onClick={(e) => { if (e.target.closest("button,a")) return; allPop(e.currentTarget.querySelector("h4").textContent, list); }}><h4>Tenure: audits and average score</h4><Combo data={tnData} /></div>
        </div>

        <div className="c">
          <div className="row">
            <h3 style={{ margin: 0, flex: 1 }}>Agent-wise report <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>(all scores in %). Click an agent row to see the last call and each parameter.</span></h3>
            <button className="g" disabled={!rows.length} onClick={() => dl("agent-report.csv", [["Center", "TL Name", "Agent Name", "Status", "Audit Count", ...params.map((p) => p.label + " %"), "Total %"], ...rows.map((r) => [r.center, r.tl, r.a, r.active ? "Active" : "Inactive", r.n, ...r.cells.map((c) => (c == null ? "" : Math.round(c * 100))), r.tot])])}>Report Download (Excel)</button>
            <button className="g" disabled={!list.length} onClick={() => dl("audit-wise-report.csv", [["Date", "Auditor", "Center", "TL Name", "Agent Name", "Customer", "Contact ID", "File", "Call length (min)", "Call Type", "Call Source", "Outcome", "Total %", ...params.map((p) => p.label + " %"), "Why"], ...list.map((h) => { const i = info(h); return [h.date, h.auditor || "-", i.center, i.tl, h.rep, h.customer, h.contactId, h.file, h.durationSec ? Math.round(h.durationSec / 6) / 10 : "", h.type, h.src || "", h.outcome, h.total, ...params.map((p) => (h.sc[p.label] && h.sc[p.label].max ? Math.round((h.sc[p.label].s / h.sc[p.label].max) * 100) : h.sc[p.label] && h.sc[p.label].na ? "BOD" : "")), h.why]; })])}>Audit-wise Download</button>
            <button className="g" onClick={() => window.print()}>Print / PDF</button>
          </div>
          {!rows.length ? <div className="empty">No audits match these filters. Run an audit on the Audit page or clear the filters.</div> : (
            <div className="sc"><table className="t dense"><thead><tr><th className="l">Center</th><th className="l">TL Name</th><th className="l">Agent Name</th><th>Status</th><th>Audit Count</th>{params.map((p) => <th key={p.label}>{p.label}<small>weight {p.max}</small></th>)}<th>Total %</th></tr></thead>
              <tbody>
                {rows.map((r) => <tr key={r.a} className="rowlink" onClick={() => setAd(r.a)} title="Click to see this agent's last call and parameters"><td className="l">{r.center}</td><td className="l">{r.tl}</td><td className="l"><b>{r.a}</b></td><td><span className={"tag " + (r.active ? "on1" : "off1")}>{r.active ? "Active" : "Inactive"}</span></td><td>{r.n}</td>{r.cells.map((c, i) => <td key={i} style={{ background: heat(c == null ? null : c * 100, weak) }}>{c == null ? "-" : pct(c * 100)}</td>)}<td style={{ background: heat(r.tot, weak), fontWeight: 600 }}>{r.tot}%</td></tr>)}
                <tr><td className="l" colSpan={3}><b>TEAM AVERAGE</b></td><td></td><td><b>{list.length}</b></td>{colAvg.map((c, i) => <td key={i} style={{ fontWeight: 700 }}>{c == null ? "-" : pct(c * 100)}</td>)}<td style={{ fontWeight: 700 }}>{Math.round(avgAll)}%</td></tr>
              </tbody></table></div>
          )}
        </div>
        {rows.length > 0 && (
          <div className="cols">
            {[["Center-wise", "center"], ["TL-wise", "tl"]].map(([t, k]) => (
              <div className="c" key={k}><h3>{t} summary</h3>
                <table className="t"><thead><tr><th className="l">{k === "center" ? "Center" : "TL Name"}</th><th>Agents</th><th>Audits</th><th>Avg %</th></tr></thead>
                  <tbody>{grp(k).map((g) => <tr key={g.g}><td className="l">{g.g}</td><td>{g.agents}</td><td>{g.n}</td><td style={{ background: heat(g.tot, weak), fontWeight: 600 }}>{g.tot}%</td></tr>)}</tbody></table>
              </div>))}
          </div>
        )}
        <p className="muted noprint" style={{ marginTop: 16 }}>To see the individual calls, their mistakes and the recordings, open <a href="/calls" style={{ fontWeight: 600 }}>Audited calls</a>.</p>
      </div>
      {ad && (() => { const d = agentDetail(ad); if (!d) return null; const i = info(d.last); const pc = (h, l) => (h.sc[l] && h.sc[l].max ? (h.sc[l].s / h.sc[l].max) * 100 : null); return (
        <Modal onClose={() => setAd(null)}>
          <div className="cust-h"><h3>{d.name}</h3><span className="muted">{i.center || "-"} · TL {i.tl || "-"}</span><span className="tag own">{d.au.length} audit{d.au.length === 1 ? "" : "s"}</span><span className="tag own">Average {d.r ? d.r.tot : "-"}%</span></div>
          <p className="muted" style={{ fontSize: 13, margin: "4px 0 8px" }}>Every call of this agent, last call first, with the score of each parameter. The Average row is the overall rate per parameter. Tap a call to open it.</p>
          <div className="sc"><table className="t dense adt"><thead><tr><th className="l">Call</th><th>Total</th>{params.map((p) => <th key={p.label}>{p.label}</th>)}</tr></thead>
            <tbody>
              <tr className="adavg"><td className="l"><b>AVERAGE</b><small className="muted"> all {d.au.length} call{d.au.length === 1 ? "" : "s"}</small></td><td style={{ background: heat(d.r ? d.r.tot : null, weak), fontWeight: 700 }}>{d.r ? d.r.tot + "%" : "-"}</td>{params.map((p, k) => { const v = d.r && d.r.cells[k] != null ? d.r.cells[k] * 100 : null; return <td key={p.label} style={{ background: heat(v, weak), fontWeight: 700 }}>{v == null ? "-" : pct(v)}</td>; })}</tr>
              {d.au.map((h, k) => <tr key={h.ts} className="rowlink adc" onClick={() => openCall(h)} title="Open this call">
                <td className="l">{k === 0 && <span className="adlast">LAST CALL</span>}<b>{h.customer || "Customer not named"}{h.contactId ? " · ID " + h.contactId : ""}</b><small className="muted">{dayT(h.ts)} · Open ›</small></td>
                <td style={{ background: heat(h.total, weak), fontWeight: 700 }}>{h.total}%</td>
                {params.map((p) => { const v = pc(h, p.label), bod = h.sc[p.label] && h.sc[p.label].na; return <td key={p.label} style={{ background: heat(v, weak) }}>{v == null ? (bod ? "BOD" : "-") : pct(v)}</td>; })}
              </tr>)}
            </tbody></table></div>
          <p className="muted" style={{ fontSize: 12, margin: "8px 0" }}>Red is below the {weak}% weak limit. BOD means the agent had no fair chance, so it is not scored.</p>
        </Modal>); })()}
      <Drill pop={pop} onClose={() => setPop(null)} info={info} params={params} weakPct={weak} passMark={passMark} taskMap={Object.fromEntries(tasks.map((t) => [t.id, t]))} onHistory={null} />
    </Gate>
  );
}
