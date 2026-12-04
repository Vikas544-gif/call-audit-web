// Adds the agent's continuation call to an existing audit: both calls are scored together as one conversation,
// so topics the agent had no chance to cover on call 1 (BOD) can be scored from call 2. The audit is replaced in place (same id).
import { upload } from "@vercel/blob/client";
import { api, getPass } from "../app/components/data";
import { mandList } from "./defaults";
import { composeAudit } from "./compose";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const safeJson = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { throw new Error("The server did not answer properly (" + (t || "empty reply").slice(0, 60).replace(/\s+/g, " ").trim() + "). Please try again."); } };
const readDur = (f) => new Promise((res) => {
  try { const u = URL.createObjectURL(f), a = new Audio(); a.preload = "metadata"; const done = (v) => { try { URL.revokeObjectURL(u); } catch {} res(v); }; a.onloadedmetadata = () => done(a.duration > 0 ? Math.round(a.duration) : 0); a.onerror = () => done(0); setTimeout(() => done(0), 4000); a.src = u; } catch { res(0); }
});

export async function continueAudit({ r, file, params, mcfg, amap, say }) {
  const t0 = Date.now(), el = () => Math.round((Date.now() - t0) / 1000) + "s";
  say("Reading the first call...");
  const sres = await api("/api/script?ts=" + r.ts);
  const sj0 = await safeJson(sres);
  const orig = (sj0 && sj0.transcript) || r.transcript || "";
  if (!orig) throw new Error("The first call's transcript is not available, so the calls cannot be combined.");
  const dur2 = await readDur(file);
  say("Uploading call 2...");
  const blob = await upload(`calls/${Date.now()}-${file.name}`, file, { access: "public", handleUploadUrl: "/api/upload", clientPayload: getPass() });
  say("Transcribing call 2... 0s");
  const st = await api("/api/transcribe", { method: "POST", body: JSON.stringify({ url: blob.url }) });
  const sj = await safeJson(st);
  if (!st.ok) throw new Error(sj.error || "Could not start the transcription");
  let transcript = null, kept = false;
  for (let i = 0; i < 700 && !transcript; i++) {
    await sleep(i < 5 ? 1000 : i < 25 ? 2000 : 3000);
    const pr = await api("/api/transcribe?id=" + encodeURIComponent(sj.id));
    const pj = await safeJson(pr);
    if (!pr.ok || pj.status === "error") throw new Error(pj.error || "Transcription failed");
    if (pj.status === "completed") { transcript = pj.transcript; kept = !!pj.kept; } else say(`Transcribing call 2... ${el()}`);
  }
  if (!transcript) throw new Error("Transcription is taking too long");
  const prevN = Array.isArray(r.clips) && r.clips.length > 1 ? r.clips.length : 1, n = prevN + 1;
  const names = (Array.isArray(r.clips) && r.clips.length > 1 ? r.clips.map((c) => c.name) : [r.file]).concat(file.name);
  const first = /^===== CALL 1 of/.test(orig) ? orig : `===== CALL 1 of ${n} - ${r.file} =====\n${orig}`;
  const text = `${first}\n\n===== CALL ${n} of ${n} - ${file.name} =====\n${transcript}`;
  say(`Scoring both calls together... ${el()}`);
  const res = await api("/api/audit", { method: "POST", body: JSON.stringify({ transcript: text, callType: r.type, params, mand: mandList(mcfg.mand), customer: r.customer, contactId: r.contactId, dropped: true, dropNote: r.incompleteReason || "", combined: { count: n, files: names } }) });
  const started = await safeJson(res);
  if (!res.ok) throw new Error(started.error || "Audit failed");
  let j = null;
  for (let i = 0; i < 900 && !j; i++) {
    await sleep(i < 3 ? 1000 : 2500);
    const gr = await api("/api/audit?id=" + encodeURIComponent(started.id));
    const gj = await safeJson(gr);
    if (!gr.ok || gj.status === "error") throw new Error(gj.error || "Audit failed");
    if (gj.status === "completed") j = gj;
  }
  if (!j) throw new Error("Scoring is taking too long, please try again");
  const ag = (amap || []).find((a) => a.name.trim().toLowerCase() === String(r.rep).trim().toLowerCase()) || { name: r.rep, center: r.center, tl: r.tl, oo: r.oo, tenure: r.tenure };
  const meta = { customer: r.customer, contactId: r.contactId, callType: r.type, strategy: r.strategy, cstatus: r.cstatus, auditor: r.auditor, dropped: true, continued: true, durationSec: (r.durationSec || 0) + dur2 || null };
  const a = composeAudit({ res: j.result, ag, file: `${n} calls combined`, meta, params, mcfg, transcript: j.transcript, ts: r.ts, date: r.date });
  // keep what already belongs to this audit (mails, tasks, recording of call 1, who audited and the call's strategy/status choices)
  a.mail = r.mail; a.tasks = r.tasks; a.hasAudio = r.hasAudio; a.audioExp = r.audioExp;
  a.strategy = r.strategy || a.strategy; a.cstatus = r.cstatus || a.cstatus;
  a.continued = true; a.continuation = { file: file.name, prevTotal: r.total, at: Date.now() };
  const clips = (Array.isArray(r.clips) && r.clips.length > 1 ? r.clips : r.hasAudio ? [{ key: String(r.ts), name: r.file }] : []).slice();
  const key2 = String(r.ts) + "-" + (clips.length + 1);
  if (kept) clips.push({ key: key2, name: file.name });
  if (clips.length > 1) a.clips = clips; else delete a.clips;
  say("Saving...");
  const sr = await api("/api/store", { method: "POST", body: JSON.stringify({ action: "audit", audit: a, transcript: j.transcript, audioIds: kept ? [sj.id] : undefined, audioKeys: kept ? [key2] : undefined }) });
  const sv = await safeJson(sr);
  if (!sr.ok) throw new Error(sv.error || "Could not save the audit");
  return sv.audit;
}
