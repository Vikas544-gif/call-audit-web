"use client";
import { useEffect, useState } from "react";
import { useStore, api } from "../components/data";
import { Gate, AdminNav, Modal } from "../components/ui";

const fd = (t) => (t ? new Date(t).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "");

export default function ArchivePage() {
  const S = useStore("full");
  const [d, setD] = useState(null), [err, setErr] = useState(""), [q, setQ] = useState(""), [play, setPlay] = useState(null), [setup, setSetup] = useState(null);
  const load = async (withKey) => {
    try {
      const r = await api("/api/archive" + (withKey ? "?setup=1" : ""));
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Failed");
      setD(j); if (withKey) setSetup(j.key);
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { if (S.configured && !S.locked) load(); }, [S.configured, S.locked]);
  const rows = ((d && d.archived) || []).filter((r) => !q.trim() || [r.agent, r.center, r.customer, r.name].some((x) => String(x || "").toLowerCase().includes(q.toLowerCase())));
  const dlUrl = (r) => "https://drive.google.com/uc?export=download&id=" + encodeURIComponent(r.fileId);
  return (
    <Gate S={S} title="Recordings archive">
      <AdminNav active="/archive" S={S} sub="Recordings archive" />
      <div className="main">
        <div className="c">
          <div className="row">
            <h3 style={{ margin: 0, flex: 1 }}>Recordings archive <span className="muted" style={{ fontSize: 13, fontWeight: 500 }}>Every saved call recording is copied to your Google Drive</span></h3>
            {d && d.meta && d.meta.folderUrl && <a href={d.meta.folderUrl} target="_blank" rel="noreferrer"><button>Open Drive folder</button></a>}
            <button className="g" onClick={() => load()}>Refresh</button>
          </div>
          {err && <div style={{ color: "var(--bad)" }}>{err}</div>}
          {d && <div className="row" style={{ marginTop: 8 }}>
            <span className="tag on1">In Drive: {d.archived.length}</span>
            <span className={"tag " + (d.pending ? "warn1" : "off1")}>Waiting to copy: {d.pending}</span>
            <span className="muted" style={{ fontSize: 13 }}>{d.meta && d.meta.lastRun ? "Last copy: " + new Date(d.meta.lastRun).toLocaleString("en-GB") : "Nothing copied yet"}. New recordings are copied automatically every few minutes.</span>
          </div>}
        </div>
        <div className="c">
          <div className="row"><input placeholder="Search agent, centre, customer" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 260 }} /></div>
          {rows.length ? (
            <div className="sc"><table className="t"><thead><tr><th>Call date</th><th className="l">Agent</th><th className="l">Centre</th><th className="l">Customer</th><th>Score</th><th>Copied</th><th>Open</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.key}><td>{fd(r.date)}</td><td className="l"><b>{r.agent}</b></td><td className="l">{r.center}</td><td className="l">{r.customer}</td><td>{r.score != null ? r.score + "%" : ""}</td><td>{fd(r.at)}</td>
                  <td style={{ whiteSpace: "nowrap" }}><button className="g" onClick={() => setPlay(r)}>Play</button> <a href={dlUrl(r)} target="_blank" rel="noreferrer"><button className="g">Download</button></a> <a href={r.url} target="_blank" rel="noreferrer"><button className="g">In Drive</button></a></td></tr>))}</tbody></table></div>
          ) : <p className="muted">{d ? "No recordings copied to Drive yet." : "Loading..."}</p>}
        </div>
        <div className="c">
          <h3 style={{ marginTop: 0 }}>How it works</h3>
          <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>A small Google Apps Script in your Google account checks for new recordings every 10 minutes, saves each one in Drive under Infinity QA Recordings / Centre / Agent, and tells this page. Recordings that expired before this feature went live cannot be copied. Play opens the Drive player (you must be signed in to the same Google account).</p>
          <button className="g" onClick={() => load(true)}>{setup ? "Setup key (keep private)" : "Show setup key"}</button>
          {setup && <div style={{ marginTop: 8 }}><input readOnly value={setup} style={{ width: "100%" }} onFocus={(e) => e.target.select()} /></div>}
        </div>
      </div>
      {play && <Modal onClose={() => setPlay(null)}><h3 style={{ marginTop: 0 }}>{play.agent} - {play.customer}</h3>
        <iframe title="Drive player" src={"https://drive.google.com/file/d/" + encodeURIComponent(play.fileId) + "/preview"} style={{ width: "100%", height: 420, border: 0 }} allow="autoplay" />
        <p className="muted" style={{ fontSize: 13 }}>{play.name}</p></Modal>}
    </Gate>
  );
}
