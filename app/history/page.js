"use client";
import { useEffect, useState } from "react";
import { useStore, colr, fmtDur, api } from "../components/data";
import { Gate, AdminNav, Modal, Detail } from "../components/ui";
import { FilterBar, useFilters } from "../components/filters";
import { infoOf } from "../../lib/filters";
import { weakParams, notScored, bodN } from "../../lib/defaults";

const dayOf = (ts) => new Date(ts).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const timeOf = (ts) => new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export default function HistoryPage() {
  const S = useStore("full");
  const F = useFilters(S);
  const { params, amap, mcfg, tasks } = S;
  const list = [...F.V.list].sort((a, b) => b.ts - a.ts);
  const passMark = mcfg.passPct == null ? 70 : mcfg.passPct;
  const [open, setOpen] = useState(null), [more, setMore] = useState(100), [xbusy, setXbusy] = useState(false);

  const [fb, setFb] = useState({});
  const loadFb = () => api("/api/feedback").then((r) => r.json()).then((j) => { const m = {}; (j.items || []).forEach((x) => { m[x.ts] = x; }); setFb(m); }).catch(() => {});
  useEffect(() => {
    if (!S.configured || S.locked) return;
    loadFb();
    const t = setInterval(() => { S.refresh(); loadFb(); }, 45000);
    return () => clearInterval(t);
  }, [S.configured, S.locked]);

  const info = (h) => infoOf(amap, h);
  const taskMap = Object.fromEntries(tasks.map((t) => [t.id, t]));

  const exportExcel = async () => {
    setXbusy(true);
    try {
      const XLSX = await import("xlsx");
      const head = ["Date", "Time", "Auditor", "Agent", "Centre", "TL", "Customer", "Contact ID", "Call Type", "Outcome", "QA Score %", "Result", "Call length (min)", ...params.map((p) => p.label + " %"), "Mistakes", "BOD count", "Weak parameters", "Why", "Feedback"];
      const aoa = [head, ...list.map((h) => {
        const i = info(h);
        return [dayOf(h.ts), timeOf(h.ts), h.auditor || "-", h.rep, i.center, i.tl || "-", h.customer || "", h.contactId || "", h.type || "", h.outcome || "", notScored(h) ? "Not scored" : h.total, notScored(h) ? "Not scored" : h.total >= passMark ? "Pass" : "Fail", h.durationSec ? Math.round(h.durationSec / 6) / 10 : "",
          ...params.map((p) => (h.sc[p.label] && h.sc[p.label].max ? Math.round((h.sc[p.label].s / h.sc[p.label].max) * 100) : h.sc[p.label] && h.sc[p.label].na ? "BOD" : "")), (h.mistakes || []).length, bodN(h), weakParams(h, params, mcfg.weakPct).map((w) => w.label).join(", "), h.why || "", fb[h.ts] ? fb[h.ts].status : "Not sent"];
      })];
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws["!cols"] = head.map((_, i) => ({ wch: i < 12 ? 14 : i < 12 + params.length ? 10 : 40 }));
      XLSX.utils.book_append_sheet(wb, ws, "Audit history");
      XLSX.writeFile(wb, "audit-history.xlsx");
    } catch (e) { window.alert("Excel export failed: " + (e.message || "unknown error")); }
    setXbusy(false);
  };

  return (
    <Gate S={S} title="Audit history">
      <AdminNav active="/history" S={S} sub="Audit history" />
      <div className="main">
        <FilterBar F={F} title="Audit history" sub="Every audit with auditor, agent, date and QA score - export to Excel or PDF" />

        <div className="c printable">
          <div className="printhead">
            <h2>Audit history report</h2>
            <p>Generated {dayOf(Date.now())} · {list.length} audits · pass mark {passMark}%</p>
          </div>
          <div className="row noprint" style={{ marginBottom: 14 }}>
            <button onClick={exportExcel} disabled={!list.length || xbusy}>{xbusy ? "Preparing..." : "Export to Excel (.xlsx)"}</button>
            <button className="g" onClick={() => window.print()} disabled={!list.length}>Export to PDF (print)</button>
            <span className="muted" style={{ fontSize: 13 }}>The export uses the filters you have set. For PDF, choose "Save as PDF" in the print dialog.</span>
          </div>
          {!list.length ? <div className="empty">No audits match these filters. Run an audit on the Audit page or clear the filters.</div> : (
            <div className="sc hist"><table className="t dense"><thead><tr>
              <th>Date</th><th className="l">Auditor</th><th className="l">Agent</th><th className="l">Centre</th><th className="l">Customer</th><th className="l">Type</th><th className="l">Outcome</th><th>QA score</th><th>Result</th><th>Mistakes</th><th>BOD</th><th>Weak</th><th>Feedback</th>
            </tr></thead>
              <tbody>{list.slice(0, more).map((h) => { const i = info(h), nm = (h.mistakes || []).length, wk = weakParams(h, params, mcfg.weakPct).length; return (
                <tr key={h.ts} className="rowlink" onClick={() => setOpen(h)}>
                  <td style={{ whiteSpace: "nowrap" }}>{dayOf(h.ts)}<small className="muted" style={{ display: "block" }}>{timeOf(h.ts)}</small></td>
                  <td className="l"><b>{h.auditor || "-"}</b></td>
                  <td className="l">{h.rep}<small className="muted" style={{ display: "block" }}>TL {i.tl || "-"}</small></td>
                  <td className="l">{i.center}</td>
                  <td className="l">{h.customer || "-"}<small className="muted" style={{ display: "block" }}>{h.contactId || ""}</small></td>
                  <td className="l">{h.type}</td>
                  <td className="l">{h.outcome}</td>
                  <td><span className="score" style={{ background: notScored(h) ? "#8a93a6" : colr(h.total) }}>{notScored(h) ? "Not scored" : h.total + "%"}</span></td>
                  <td><span className={"tag " + (notScored(h) ? "own" : h.total >= passMark ? "on1" : "bad")}>{notScored(h) ? "BOD" : h.total >= passMark ? "Pass" : "Fail"}</span></td>
                  <td style={{ color: nm ? "var(--bad)" : "var(--good)", fontWeight: 600 }}>{nm}</td>
                  <td style={{ color: bodN(h) ? "var(--accent, #6c5ce7)" : "var(--mute)", fontWeight: 600 }}>{bodN(h)}</td>
                  <td style={{ color: wk ? "var(--warn)" : "var(--mute)", fontWeight: 600 }}>{wk}</td>
                  <td>{fb[h.ts] ? <span className={"tag " + (fb[h.ts].status === "Complete" ? "on1" : "warn1")} title={`Agent: ${fb[h.ts].agent ? "done" : "waiting"} · Trainer: ${fb[h.ts].trainer ? "done" : "waiting"} · TL: ${fb[h.ts].tl ? "done" : "waiting"}`}>{fb[h.ts].status}</span> : <span className="muted">Not sent</span>}</td>
                </tr>); })}
              </tbody></table>
              {list.length > more && <div className="row noprint" style={{ justifyContent: "center", margin: "12px 0 4px" }}><button className="g" onClick={() => setMore(more + 200)}>Show more ({list.length - more} remaining)</button></div>}
            </div>)}
          <p className="muted noprint" style={{ marginBottom: 0, fontSize: 13 }}>Click any row to open the full audit: mistakes, script, recording and follow-ups.</p>
        </div>
      </div>
      {open && <Modal onClose={() => setOpen(null)}><Detail r={open} info={info(open)} params={params} weakPct={mcfg.weakPct} taskMap={taskMap} mailBtns /></Modal>}
    </Gate>
  );
}

