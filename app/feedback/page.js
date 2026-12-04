"use client";
import { useEffect, useState } from "react";
import { useStore, colr, api } from "../components/data";
import { Gate, AdminNav } from "../components/ui";

const YN = { yes: "Yes", no: "No", partly: "Partly" };
const when = (t) => (t ? new Date(t).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : "");

export default function FeedbackPage() {
  const S = useStore("full");
  const [items, setItems] = useState(null), [flt, setFlt] = useState("All");
  const load = () => api("/api/feedback").then((r) => r.json()).then((j) => setItems(j.items || [])).catch(() => setItems([]));
  useEffect(() => {
    if (!S.configured || S.locked) return;
    load();
    const t = setInterval(load, 45000);
    return () => clearInterval(t);
  }, [S.configured, S.locked]);
  const list = (items || []).filter((x) => flt === "All" || x.status === flt);
  const done = (items || []).filter((x) => x.status === "Complete").length;
  return (
    <Gate S={S} title="Feedback">
      <AdminNav active="/feedback" S={S} sub="Agent and trainer feedback" />
      <div className="main">
        <div className="c">
          <h3>Feedback on audits <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>An audit is Complete when the agent and the trainer have both answered. The TL confirmation is shown next to them</span></h3>
          <div className="row" style={{ marginBottom: 12 }}>
            <div className="seg">{["All", "Pending", "Complete"].map((f) => <button key={f} className={flt === f ? "on" : ""} onClick={() => setFlt(f)}>{f}</button>)}</div>
            <span className="muted" style={{ fontSize: 13 }}>{items ? `${items.length} sent, ${done} complete, ${items.length - done} pending` : "Loading..."}</span>
          </div>
          {items && !list.length ? <div className="empty">{items.length ? "Nothing in this filter." : "No feedback link sent yet. Use the Mail buttons on an audit (Audited calls, History or Agents) to send one."}</div> : (
            <div className="sc"><table className="t dense"><thead><tr><th>Date</th><th className="l">Agent</th><th className="l">Customer</th><th>Score</th><th className="l">Agent feedback</th><th className="l">Trainer confirmation</th><th className="l">TL confirmation</th><th>Status</th></tr></thead>
              <tbody>{list.map((x) => (
                <tr key={x.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{x.date}</td>
                  <td className="l"><b>{x.rep}</b></td>
                  <td className="l">{x.customer || "-"}</td>
                  <td>{x.score != null ? <span className="score" style={{ background: colr(x.score) }}>{x.score}%</span> : "-"}</td>
                  <td className="l" style={{ minWidth: 240 }}>{x.agent ? (
                    <div><span className="tag on1">Given {when(x.agent.at)}</span>
                      <div>Trainer trained properly: <b>{YN[x.agent.trainerOk] || x.agent.trainerOk}</b></div>
                      {x.agent.tlIssue ? <div>TL issue: {x.agent.tlIssue}</div> : null}
                      {x.agent.text ? <div className="muted">{x.agent.text}</div> : null}</div>) : <span className="tag warn1">Waiting</span>}</td>
                  <td className="l" style={{ minWidth: 220 }}>{x.trainer ? (
                    <div><span className="tag on1">Given {when(x.trainer.at)}</span>
                      <div>Training given: <b>{YN[x.trainer.done] || x.trainer.done}</b>{x.trainer.date ? " on " + x.trainer.date : ""} <span className="muted">by {x.trainer.name}</span></div>
                      {x.trainer.remarks ? <div className="muted">{x.trainer.remarks}</div> : null}</div>) : <span className="tag warn1">Waiting</span>}</td>
                  <td className="l" style={{ minWidth: 200 }}>{x.tl ? (
                    <div><span className="tag on1">Given {when(x.tl.at)}</span>
                      <div>Training given: <b>{YN[x.tl.done] || x.tl.done}</b>{x.tl.date ? " on " + x.tl.date : ""} <span className="muted">by {x.tl.name}</span></div>
                      {x.tl.remarks ? <div className="muted">{x.tl.remarks}</div> : null}</div>) : <span className="tag warn1">Waiting</span>}</td>
                  <td><span className={"tag " + (x.status === "Complete" ? "on1" : "warn1")}>{x.status}</span></td>
                </tr>))}
              </tbody></table></div>)}
        </div>
      </div>
    </Gate>
  );
}
