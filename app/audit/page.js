"use client";
import { useEffect, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import { useStore, api, getPass, nextTs, colr, fmtDur, CTYPES, SRCS, STRATS, STATUSES } from "../components/data";
import { Lock, Setup, Logo, ThemePicker, Modal, Detail, Skl } from "../components/ui";
import { mandList, weakParams } from "../../lib/defaults";
import { composeAudit, mergeCallAudits } from "../../lib/compose";

const POOL = 6; // calls processed at the same time (safe for the free API keys)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// a server crash/timeout answers with a text page, not JSON - turn that into a readable error
const safeJson = async (r) => {
  const t = await r.text();
  try { return JSON.parse(t); } catch { throw new Error("The server did not answer properly (" + (t || "empty reply").slice(0, 60).replace(/\s+/g, " ").trim() + "). Please try again."); }
};
const fkey = (f) => `${f.name}|${f.size}|${f.lastModified}`;

export default function AuditPage() {
  const S = useStore("audit");
  const [agent, setAgent] = useState(""), [customer, setCustomer] = useState(""), [contactId, setContactId] = useState("");
  const [auditor, setAuditor] = useState("");
  const [lang, setLang] = useState("auto"), [callType, setCallType] = useState(CTYPES[0]), [src, setSrc] = useState(SRCS[0]), [strategy, setStrategy] = useState("Auto"), [cstatus, setCstatus] = useState("Auto"), [dropped, setDropped] = useState(false), [dropNote, setDropNote] = useState("");
  const [files, setFiles] = useState([]), [fileKey, setFileKey] = useState(0), [jobs, setJobs] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [mine, setMine] = useState([]), [cur, setCur] = useState(null), [drag, setDrag] = useState(false);
  const [srcMap, setSrcMap] = useState({});
  const urls = useRef({}), [dur, setDur] = useState({}), [audioMap, setAudioMap] = useState({});

  // every chosen call gets a player and its length (read in the browser, nothing is uploaded for this)
  useEffect(() => {
    files.forEach((f) => {
      const k = fkey(f);
      if (urls.current[k]) return;
      // if the browser cannot make a preview, the audit still works (just without the player)
      try {
        const u = URL.createObjectURL(f);
        urls.current[k] = u;
        const a = new Audio();
        a.preload = "metadata";
        a.onloadedmetadata = () => setDur((d) => ({ ...d, [k]: a.duration }));
        a.onerror = () => setDur((d) => ({ ...d, [k]: -1 }));
        a.src = u;
      } catch { urls.current[k] = ""; setDur((d) => ({ ...d, [k]: -1 })); }
    });
  }, [files]);
  const totalSec = files.reduce((x, f) => x + (dur[fkey(f)] > 0 ? dur[fkey(f)] : 0), 0);

  useEffect(() => { try { setMine(JSON.parse(sessionStorage.getItem("mine") || "[]")); } catch {} }, []);
  useEffect(() => { try { setAuditor(localStorage.getItem("caaud") || ""); } catch {} }, []);
  const keep = (list) => { try { sessionStorage.setItem("mine", JSON.stringify(list.slice(0, 30))); } catch {} return list; };
  const addMine = (a) => setMine((m) => keep([a, ...m.filter((x) => x.ts !== a.ts)]));
  const patchMine = (ts, p) => setMine((m) => keep(m.map((x) => (x.ts === ts ? { ...x, ...p } : x))));
  const setJob = (id, p) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...p } : j)));

  const active = S.amap.filter((a) => a.active !== false);
  const ag = active.find((a) => a.name.trim().toLowerCase() === agent.trim().toLowerCase());
  const info = (h) => S.amap.find((a) => a.name.toLowerCase() === h.rep.toLowerCase()) || { center: h.center || "-", tl: h.tl || "-" };

  // upload -> transcribe (the browser asks every second until the text is back)
  const transcribeOne = async (f, id, el) => {
    setJob(id, { msg: "Uploading..." });
    const blob = await upload(`calls/${Date.now()}-${f.name}`, f, { access: "public", handleUploadUrl: "/api/upload", clientPayload: getPass() });
    setJob(id, { msg: "Transcribing... 0s" });
    const st = await api("/api/transcribe", { method: "POST", body: JSON.stringify({ url: blob.url, lang }) });
    const sj = await safeJson(st);
    if (!st.ok) throw new Error(sj.error || "Could not start the transcription");
    const lg = sj.lang ? ` (${String(sj.lang).toUpperCase()})` : "";
    if (sj.lang) setJob(id, { msg: `Transcribing${lg}... 0s` });
    let transcript = null, kept = false, talk = null;
    for (let i = 0; i < 700 && !transcript; i++) {
      await sleep(i < 5 ? 1000 : i < 25 ? 2000 : 3000); // quick at first, then calmer (fewer server calls on long calls)
      const pr = await api("/api/transcribe?id=" + encodeURIComponent(sj.id));
      const pj = await safeJson(pr);
      if (!pr.ok) throw new Error(pj.error || "Transcription failed");
      if (pj.status === "error") throw new Error(pj.error || "Transcription failed");
      if (pj.status === "completed") { transcript = pj.transcript; kept = !!pj.kept; talk = pj.talk || null; } else setJob(id, { msg: `Transcribing${lg}... ${el()}` });
    }
    if (!transcript) throw new Error("Transcription is taking too long");
    return { transcript, sj, kept, talk };
  };

  // ask the AI once, until the scoring job is done
  const scoreText = async (text, meta, params, mcfg, extra) => {
    const res = await api("/api/audit", { method: "POST", body: JSON.stringify({ transcript: text, callType: meta.callType, params, objs: mandList(mcfg.objs), customer: meta.customer, contactId: meta.contactId, dropped: !!meta.dropped, dropNote: meta.dropNote || "", durationSec: meta.durationSec || 0, ...extra }) });
    const started = await safeJson(res);
    if (!res.ok) throw new Error(started.error || "Audit failed");
    // scoring runs as a small job so long calls never hit the server time limit - we ask until it is done
    for (let i = 0; i < 900; i++) {
      await sleep(i < 3 ? 1000 : 1500);
      const gr = await api("/api/audit?id=" + encodeURIComponent(started.id));
      const gj = await safeJson(gr);
      if (!gr.ok) throw new Error(gj.error || "Audit failed");
      if (gj.status === "error") throw new Error(gj.error || "Audit failed");
      if (gj.status === "completed") return gj;
    }
    throw new Error("Scoring is taking too long, please try again");
  };

  // upload -> transcribe -> AI scoring -> save -> emails in the background
  const processOne = async (f, id, meta0, agt, params, mcfg) => {
    const meta = { ...meta0, durationSec: dur[fkey(f)] > 0 ? Math.round(dur[fkey(f)]) : null };
    const t0 = Date.now(), el = () => Math.round((Date.now() - t0) / 1000) + "s";
    try {
      const { transcript, sj, kept, talk } = await transcribeOne(f, id, el);
      setJob(id, { msg: `Scoring... ${el()}` });
      const j = await scoreText(transcript, meta, params, mcfg);
      const r = composeAudit({ res: j.result, ag: agt, file: f.name, meta: { ...meta, talk }, params, mcfg, transcript: j.transcript, ts: nextTs(), date: new Date().toLocaleString("en-GB") });
      setJob(id, { msg: "Saving..." });
      const sr = await api("/api/store", { method: "POST", body: JSON.stringify({ action: "audit", audit: r, transcript: j.transcript, audioId: kept ? sj.id : undefined }) });
      const sv = await safeJson(sr);
      if (!sr.ok) throw new Error(sv.error || "Could not save the audit");
      const saved = sv.audit;
      addMine({ ...saved, transcript: j.transcript });
      if (urls.current[fkey(f)]) setAudioMap((m) => ({ ...m, [saved.ts]: urls.current[fkey(f)] }));
      setJob(id, { msg: `Done in ${el()}${r.followup ? ` - follow-up call #${r.followup.n} of this customer` : ""}`, done: true, score: saved.total, ts: saved.ts });
      if (mcfg.auto) {
        // the result is already on screen; the emails go out in the background
        api("/api/notify", { method: "POST", body: JSON.stringify({ audit: saved, mode: "all" }) })
          .then(async (nr) => { const nj = await safeJson(nr); patchMine(saved.ts, nr.ok ? { mail: nj.mail, tasks: nj.tasks } : { mail: { err: nj.error || "Email failed" } }); })
          .catch((e) => patchMine(saved.ts, { mail: { err: e.message } }));
      }
    } catch (e) { setJob(id, { msg: e.message, error: true }); }
  };

  // several recordings of the SAME customer in one go: transcribe each, then ONE combined audit
  // (one score + one report over the whole conversation arc; every recording stays playable)
  const processCombined = async (list, rows, meta0, agt, params, mcfg) => {
    const t0 = Date.now(), el = () => Math.round((Date.now() - t0) / 1000) + "s";
    const scoreRow = rows[rows.length - 1];
    try {
      const parts = new Array(list.length);
      let idx = 0;
      const worker = async () => {
        while (idx < list.length) {
          const i = idx++;
          try {
            parts[i] = await transcribeOne(list[i], rows[i].id, el);
            setJob(rows[i].id, { msg: `Transcribed in ${el()}`, done: true });
          } catch (e) { setJob(rows[i].id, { msg: e.message, error: true }); throw e; }
        }
      };
      await Promise.all(Array.from({ length: Math.min(2, list.length) }, worker));
      const n = list.length, names = list.map((f) => f.name);
      const text = parts.map((p, i) => `===== CALL ${i + 1} of ${n} - ${names[i]} =====\n${p.transcript}`).join("\n\n");
      // every call is scored on its own; the combined audit shows each call's score and their average
      const perCall = [];
      for (let i = 0; i < n; i++) {
        setJob(scoreRow.id, { msg: `Scoring call ${i + 1} of ${n}... ${el()}` });
        const mi = { ...meta0, dropped: !!meta0.dropped && i < n - 1, continued: true, durationSec: dur[fkey(list[i])] > 0 ? Math.round(dur[fkey(list[i])]) : null, talk: parts[i].talk || null };
        const ji = await scoreText(parts[i].transcript, mi, params, mcfg, i > 0 ? { forceFollowup: true } : undefined);
        perCall.push({ file: names[i], a: composeAudit({ res: ji.result, ag: agt, file: names[i], meta: mi, params, mcfg: i > 0 ? { ...mcfg, delayOn: false } : mcfg, transcript: ji.transcript, ts: nextTs(), date: new Date().toLocaleString("en-GB") }) });
      }
      const r = mergeCallAudits(perCall, { file: `${n} calls combined`, ts: nextTs(), date: new Date().toLocaleString("en-GB"), continued: !!meta0.dropped || undefined });
      const audioIds = [];
      r.clips = [];
      parts.forEach((p, i) => {
        if (!p.kept) return;
        r.clips.push({ key: String(r.ts) + (r.clips.length ? "-" + (r.clips.length + 1) : ""), name: names[i] });
        audioIds.push(p.sj.id);
      });
      setJob(scoreRow.id, { msg: "Saving..." });
      const sr = await api("/api/store", { method: "POST", body: JSON.stringify({ action: "audit", audit: r, transcript: text, audioIds }) });
      const sv = await safeJson(sr);
      if (!sr.ok) throw new Error(sv.error || "Could not save the audit");
      const saved = sv.audit;
      addMine({ ...saved, transcript: text });
      rows.forEach((row, i) => { if (perCall[i]) setJob(row.id, { msg: `Call ${i + 1} scored ${perCall[i].a.total}%`, done: true, score: perCall[i].a.total, ts: saved.ts }); });
      setJob(scoreRow.id, { msg: `Done in ${el()} - ${n} calls scored separately, the audit shows the average${saved.followup ? ` (this customer had ${saved.followup.n - 1} earlier)` : ""}`, done: true, score: saved.total, ts: saved.ts });
      if (mcfg.auto) {
        api("/api/notify", { method: "POST", body: JSON.stringify({ audit: saved, mode: "all" }) })
          .then(async (nr) => { const nj = await safeJson(nr); patchMine(saved.ts, nr.ok ? { mail: nj.mail, tasks: nj.tasks } : { mail: { err: nj.error || "Email failed" } }); })
          .catch((e) => patchMine(saved.ts, { mail: { err: e.message } }));
      }
    } catch (e) { setJob(scoreRow.id, { msg: e.message, error: true }); }
  };

  const run = async () => {
    setErr("");
    if (!ag) { setErr("Choose an agent from the list."); return; }
    if (!customer.trim() && !contactId.trim()) { setErr("Enter the customer name or the contact ID, so the call is easy to find later."); return; }
    if (!auditor.trim()) { setErr("Enter the auditor name, so we know who audited the call."); return; }
    const aud = (() => { const t = auditor.trim(), lc = t.toLowerCase(), l = S.auditors || []; const ex = l.find((a) => String(a).trim().toLowerCase() === lc); if (ex) return ex; const m = l.filter((a) => String(a).trim().toLowerCase().startsWith(lc + " ")); return m.length === 1 ? m[0] : t; })();
    if (aud !== auditor.trim()) setAuditor(aud);
    try { localStorage.setItem("caaud", aud); } catch {}
    if (!files.length) return;
    const meta = { customer, contactId, callType, src, strategy, cstatus, auditor: aud, dropped, dropNote: dropped ? dropNote.trim() : "" }, list = [...files];
    const doComb = dropped && list.length > 1;
    const rowOf = (f, i) => ({ id: `${i}-${Date.now()}`, name: (doComb ? `Call ${i + 1}: ` : "") + f.name + (dur[fkey(f)] > 0 ? ` (${fmtDur(dur[fkey(f)])} min)` : ""), msg: "Waiting..." });
    const init = list.map(rowOf);
    if (doComb) init.push({ id: "comb-" + Date.now(), name: `Combined audit (one score for all ${list.length} calls)`, msg: "Waiting for the calls..." });
    setJobs(init); setBusy(true);
    if (doComb) {
      await processCombined(list, init, meta, ag, S.params, S.mcfg);
    } else {
      let idx = 0;
      const worker = async () => { while (idx < list.length) { const i = idx++; await processOne(list[i], init[i].id, { ...meta, src: srcMap[fkey(list[i])] || src }, ag, S.params, S.mcfg); } };
      await Promise.all(Array.from({ length: Math.min(POOL, list.length) }, worker));
    }
    setBusy(false); setFiles([]); setFileKey((k) => k + 1); setCustomer(""); setContactId(""); setDropped(false); setDropNote("");
  };

  if (!S.ready) return <Skl />;
  if (S.locked) return <Lock title="Audit page" wrong={S.wrong} onUnlock={S.unlock} />;
  if (!S.configured || S.error) return <Setup error={S.error} />;

  return (
    <div>
      <header className="top">
        <div className="brand"><Logo /><div><b>Sales Call Audit</b><span>Audit page</span></div></div>
        {S.role === "admin" && <div className="tabs"><a href="/dashboard">Dashboard ↗</a><a href="/calls">Audited calls ↗</a><a href="/mistakes">AI Mistakes ↗</a></div>}
        <ThemePicker />
      </header>
      <div className="main">
        <div className="c">
          <h3>New audit</h3>
          {!active.length && <p style={{ color: "var(--bad)" }}>No active agents yet. Ask the admin to add agents in Dashboard &gt; Settings &gt; Agent mapping.</p>}
          <div className="fg">
            <label>Auditor name<input list="audl" placeholder="Who is auditing this call?" value={auditor} onChange={(e) => setAuditor(e.target.value)} />
              <datalist id="audl">{(S.auditors || []).map((a) => <option key={a} value={a} />)}</datalist>
              <span style={{ fontWeight: 500, color: auditor.trim() ? "var(--good)" : "var(--mute)" }}>{auditor.trim() ? "Saved on every audit you run" : "Required"}</span></label>
            <label>Agent<input list="agl" placeholder="Start typing the agent name" value={agent} onChange={(e) => setAgent(e.target.value)} />
              <datalist id="agl">{active.map((a) => <option key={a.name} value={a.name}>{a.center} / TL: {a.tl || "-"}</option>)}</datalist>
              <span style={{ fontWeight: 500, color: ag ? "var(--good)" : "var(--mute)" }}>{ag ? `${ag.center} · TL: ${ag.tl || "-"}` : "Pick a name from the list"}</span></label>
            <label>Customer name<input placeholder="e.g. Ramesh Kulkarni" value={customer} onChange={(e) => setCustomer(e.target.value)} /></label>
            <label>Contact ID<input placeholder="contact_id" value={contactId} onChange={(e) => setContactId(e.target.value)} /></label>
          </div>
          <div className="fg">
            <label>Call type<select value={callType} onChange={(e) => setCallType(e.target.value)}>{CTYPES.map((x) => <option key={x}>{x}</option>)}</select></label>
            <label>Call source<select value={src} onChange={(e) => setSrc(e.target.value)}>{SRCS.map((x) => <option key={x}>{x}</option>)}</select></label>
            <label>Strategy<select value={strategy} onChange={(e) => setStrategy(e.target.value)}><option value="Auto">Auto (AI decides)</option>{STRATS.map((x) => <option key={x}>{x}</option>)}</select></label>
            <label>Call status<select value={cstatus} onChange={(e) => setCstatus(e.target.value)}><option value="Auto">Auto (AI decides)</option>{STATUSES.map((x) => <option key={x}>{x}</option>)}</select></label>
            <label>Call language<select value={lang} onChange={(e) => setLang(e.target.value)}><option value="auto">Auto (find it from the call)</option><option value="hi">Hindi</option><option value="en">English</option><option value="mr">Marathi</option><option value="ur">Urdu</option><option value="kn">Kannada</option><option value="ta">Tamil</option><option value="te">Telugu</option><option value="ml">Malayalam</option><option value="bn">Bengali</option><option value="gu">Gujarati</option><option value="pa">Punjabi</option><option value="or">Odia</option><option value="as">Assamese</option></select>
              <span style={{ fontWeight: 500 }}>{lang === "auto" ? "Auto: Hindi, English, Marathi and Urdu read as they do today. For any other Indian language pick it here." : "The call is transcribed in the language you pick. Expect a rougher script for languages other than Hindi, English, Marathi and Urdu."}</span></label>
            <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 8 }}>
              <label style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 8, cursor: "pointer", fontWeight: 600 }}><input type="checkbox" checked={dropped} onChange={(e) => setDropped(e.target.checked)} style={{ width: 17, height: 17, flex: "none", margin: 0 }} /> Call was cut? (optional) <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>The AI already checks this by itself from the call and gives BOD (benefit of doubt) only where the agent had no chance. Tick only to force it.</span></label>
              {dropped && <input type="text" value={dropNote} onChange={(e) => setDropNote(e.target.value)} placeholder="Short note (optional), e.g. customer line got cut after 2 minutes" />}
              {dropped && <div style={{ fontSize: 13, color: "var(--good)", fontWeight: 600 }}>{files.length > 1 ? `Continuation added: these ${files.length} recordings are audited together as one conversation, so topics covered in the next call are scored.` : "Optional: also add the agent's continuation call (the next call to this customer) in the box below. Both are audited together and the missed topics can be scored from it."}</div>}
            </div>
          </div>
          <label className={"drop" + (drag ? " on" : "")} onDragOver={(e) => { e.preventDefault(); if (!busy) setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); if (busy) return; const fl = [...e.dataTransfer.files].filter((f) => /^(audio|video)\//.test(f.type) || /\.(mp3|wav|m4a|aac|ogg|oga|opus|amr|wma|flac|mpeg|mpg|mpga|mp2|mp4|m4v|webm|3gp|3gpp|3g2|mov|mka|aiff?|caf|wv)$/i.test(f.name)); if (fl.length) setFiles(fl); }}>
            <input className="vh" key={fileKey} type="file" accept="audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.amr,.wma,.flac,.mpeg,.mpg,.mpga,.mp4,.webm,.3gp,.3gpp,.mov,.mka,.aiff,.caf" multiple onChange={(e) => setFiles([...e.target.files])} disabled={busy} />
            <b>{files.length ? "Choose different recordings" : "Drop call recordings here"}</b>
            <span>or click to choose files. MP3, WAV, M4A, AAC, OGG, OPUS, AMR, MPEG, MP4 and more. You can add many calls at once.</span>
          </label>
          {files.length > 0 && (
            <div>
              <div className="muted" style={{ marginTop: 8, fontSize: 13 }}><b>{files.length}</b> {files.length === 1 ? "call" : "calls"} selected{totalSec > 0 ? <span> &middot; total <b>{Math.round(totalSec / 60)} min</b></span> : null}. You can listen to each call before you run the audit.</div>
              {files.map((f, i) => { const k = fkey(f), d = dur[k]; return (
                <div className="fb" key={k + i}>
                  <div className="fbh"><b title={f.name}>{f.name}</b><span className="tag own">{d == null ? "reading..." : d > 0 ? fmtDur(d) + " min" : "length unknown"}</span><span className="muted" style={{ fontSize: 12 }}>{(f.size / 1048576).toFixed(1)} MB</span>{!busy && <button className="g" style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => setFiles(files.filter((_, j) => j !== i))}>Remove</button>}</div>
                  {urls.current[k] ? <audio controls preload="metadata" src={urls.current[k]} style={{ width: "100%" }} /> : null}
                  {files.length > 1 && !dropped && <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}><span className="muted" style={{ fontWeight: 600 }}>Call source:</span><select value={srcMap[k] || src} onChange={(e) => setSrcMap((m) => ({ ...m, [k]: e.target.value }))} disabled={busy} style={{ padding: "4px 10px", fontSize: 13, borderRadius: 8 }}>{SRCS.map((x) => <option key={x}>{x}</option>)}</select></div>}
                </div>); })}
            </div>)}
          <div style={{ marginTop: 10 }}><button disabled={busy || !files.length} onClick={run}>{busy ? "Running..." : `Run audit${files.length ? ` (${files.length} ${files.length === 1 ? "call" : "calls"})` : ""}`}</button>
            {files.length > 1 && !dropped && <span className="muted" style={{ marginLeft: 10, fontSize: 13 }}>{POOL} calls run at the same time. Customer details above apply to all - pick each call's source in its row.</span>}</div>
          {err && <p style={{ color: "var(--bad)" }}>{err}</p>}
        </div>

        {jobs.length > 0 && (
          <div className="c"><h3>Progress</h3>
            {jobs.map((j) => (
              <div className="job" key={j.id}>
                {!j.done && !j.error && <span className="spin" />}
                <span className="nm">{j.name}</span>
                <span style={{ color: j.error ? "var(--bad)" : j.done ? "var(--good)" : "var(--mute)", fontWeight: 600 }}>{j.msg}</span>
                {j.done && <span className="score" style={{ background: colr(j.score) }}>{j.score}%</span>}
                {j.done && <button className="g" onClick={() => setCur(mine.find((x) => x.ts === j.ts) || null)}>View</button>}
              </div>))}
          </div>)}

        <div className="c"><h3>Your audits in this session <span className="muted" style={{ fontWeight: 600, fontSize: 13 }}>({mine.length})</span></h3>
          {!mine.length && <div className="empty">Audits you run will show here. Click one to see the mistakes and the call script.</div>}
          <div className="cg">
            {mine.map((h) => { const nm = (h.mistakes || []).length + (h.aiMistakes || []).length, wk = weakParams(h, S.params, S.mcfg.weakPct).length; return (
              <div key={h.ts} className="cd" onClick={() => setCur(h)}>
                <div className="h"><div><b>{h.customer || "Customer not named"}</b><small>{h.contactId ? `Contact ID: ${h.contactId}` : "No contact ID"}</small></div><span className="score" style={{ background: colr(h.total) }}>{h.total}%</span></div>
                <div className="cu muted">{h.rep}, {info(h).center}{h.auditor ? ` · Auditor: ${h.auditor}` : ""}</div>
                <div className="m">{h.durationSec ? <span>{fmtDur(h.durationSec)} min</span> : null}{audioMap[h.ts] ? <span>🎧 Listen</span> : null}<span style={{ color: nm ? "var(--bad)" : "var(--good)" }}>{nm} mistake{nm === 1 ? "" : "s"}</span><span>{wk} weak parameter{wk === 1 ? "" : "s"}</span><span>{h.outcome}</span>{(h.delayPenalty || 0) > 0 && <span style={{ color: "var(--bad)" }}>Late opening</span>}{h.mail && h.mail.agent && <span>Email sent</span>}</div>
              </div>); })}
          </div>
        </div>
      </div>
      {cur && <Modal onClose={() => setCur(null)}><Detail r={cur} info={info(cur)} params={S.params} weakPct={S.mcfg.weakPct} taskMap={{}} audioUrl={audioMap[cur.ts]} /></Modal>}
    </div>
  );
    }
