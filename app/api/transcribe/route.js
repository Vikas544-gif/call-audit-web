import { del } from "@vercel/blob";
import { configured, pipeline, roleOf, newId } from "../../../lib/db";
import { buildTranscript } from "../../../lib/transcript";
import { parseEntry, DAY } from "../../../lib/audio";
import { parse } from "../../../lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const AAI = process.env.AAI_BASE || "https://api.assemblyai.com/v2";
const H = () => ({ authorization: process.env.ASSEMBLYAI_API_KEY, "content-type": "application/json" });

// Two engines. AssemblyAI stays exactly as it is today for the languages it covers well (Hindi, English,
// Marathi, Urdu). Google's gemini-3.5-transcribe (free tier) reads every other Indian language and is used
// only for those. The auditor can pick a language by hand; on "Auto" the language is detected per call.
const GEM = process.env.GEMINI_BASE || "https://generativelanguage.googleapis.com/v1beta";
const STT = process.env.GEMINI_STT_MODEL || "gemini-3.5-transcribe";
const ID_MODEL = process.env.GEMINI_STT_LANG_MODEL || "gemini-3.5-flash";
const GEM_LANGS = { kn: "kn-IN", ta: "ta-IN", te: "te-IN", ml: "ml-IN", bn: "bn-IN", gu: "gu-IN", pa: "pa-Guru-IN", or: "or-IN", as: "as-IN" };
const AAI_LANGS = ["hi", "en", "mr", "ur"];
const MIME = { mp3: "audio/mp3", mpga: "audio/mp3", mpeg: "audio/mpeg", m4a: "audio/m4a", mp4: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/opus", aac: "audio/aac", flac: "audio/flac", aiff: "audio/aiff", aif: "audio/aiff", webm: "audio/webm", amr: "audio/amr" };
const mimeOf = (u) => { const m = String(u || "").split("?")[0].match(/\.([a-z0-9]+)$/i); return (m && MIME[m[1].toLowerCase()]) || "audio/mp3"; };
const sec = (v) => { if (v == null || v === "") return null; if (typeof v === "number") return v; const m = String(v).match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
const mmss = (s) => `${String(Math.floor((s || 0) / 60)).padStart(2, "0")}:${String(Math.floor((s || 0) % 60)).padStart(2, "0")}`;

// Which language is this recording in? One cheap Google call on the same audio, so a call never has to be
// marked by hand. Empty answer = could not tell, and the call then keeps the normal AssemblyAI path.
async function detectLang(url) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return "";
  try {
    const body = {
      model: ID_MODEL,
      input: [
        { type: "audio", uri: url, mime_type: mimeOf(url) },
        { type: "text", text: "Which language is mostly spoken in this recording? Answer with one code only, nothing else: hi, en, mr, ur, kn, ta, te, ml, bn, gu, pa, or, as. If the speech is mostly English, or mixed Hindi and English, answer en or hi." },
      ],
    };
    const r = await fetch(`${GEM}/interactions`, { method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    const t = String(((j && j.steps) || []).flatMap((s) => (s && s.content) || []).map((c) => c.text || "").join(" ")).toLowerCase();
    const m = t.match(/\b(kn|ta|te|ml|bn|gu|pa|or|as|mr|ur|hi|en)\b/);
    return m ? m[1] : "";
  } catch { return ""; }
}

// Google's word annotations (speaker + times) grouped back into speaker turns: "[mm:ss] Speaker A: words"
function sttScript(j) {
  const w = [];
  for (const s of (j && j.steps) || []) for (const c of (s && s.content) || []) for (const a of (c && c.annotations) || []) if (a && /word/i.test(String(a.type || "")) && a.text) w.push(a);
  const ms = w.reduce((m, a) => Math.max(m, sec(a.end_offset) || 0), 0) > 3000; // offsets come in seconds or in milliseconds
  const t = (v) => { const x = sec(v); return x == null ? null : ms ? x / 1000 : x; };
  const who = {};
  const nm = (k) => { const s = String(k == null || k === "" ? "1" : k); if (!who[s]) who[s] = String.fromCharCode(65 + Object.keys(who).length); return who[s]; };
  const talk = {}, rows = [];
  w.forEach((a) => {
    const s = nm(a.speaker), st = t(a.start_offset), en = t(a.end_offset), last = rows[rows.length - 1];
    if (!last || last.s !== s) rows.push({ s, t: st, w: [a.text] });
    else { last.w.push(a.text); if (last.t == null) last.t = st; }
    if (st != null && en != null && en > st) talk[s] = (talk[s] || 0) + (en - st);
  });
  let text = "";
  rows.forEach((r) => { text += `[${mmss(r.t == null ? 0 : r.t)}] Speaker ${r.s}: ${r.w.join(" ").trim()}\n`; });
  text = text.trim();
  if (!text) text = String((j && j.output_text) || "").trim();
  Object.keys(talk).forEach((k) => { talk[k] = Math.round(talk[k]); });
  return { text, talk: Object.keys(talk).length ? talk : null };
}

async function sttGet(id, e) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return Response.json({ status: "error", error: "No Google API key is set, so this language cannot be transcribed yet" });
  // one Google request at a time per recording: the browser simply asks again until the script is back
  let lock = null;
  try { const [r] = await pipeline([["SET", "txlock:" + id, "1", "NX", "EX", "60"]]); lock = r; } catch {}
  if (lock !== "OK") return Response.json({ status: "processing" });
  try {
    const body = {
      model: STT,
      input: [{ type: "audio", uri: e.url, mime_type: mimeOf(e.url) }],
      generation_config: { transcription_config: { language_codes: e.lang ? [e.lang] : [], mode: { type: "verbatim", diarization_mode: "speaker", timestamp_granularities: ["word"] } } },
    };
    const r = await fetch(`${GEM}/interactions`, { method: "POST", headers: { "x-goog-api-key": key, "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) {
      await cleanup(id);
      const m = (j && j.error && (j.error.message || j.error.status)) || `Google answered ${r.status}`;
      return Response.json({ status: "error", error: "Transcription failed: " + String(m).slice(0, 300) });
    }
    const b = sttScript(j);
    if (!b.text || b.text.length < 40) { await cleanup(id); return Response.json({ status: "error", error: "No speech found in the audio, or the audio is too short" }); }
    const keep = await keepDays();
    if (keep > 0) return Response.json({ status: "completed", transcript: b.text, talk: b.talk, duration: null, kept: true });
    await cleanup(id); // keepDays = 0: the audio is deleted as soon as it is transcribed
    return Response.json({ status: "completed", transcript: b.text, talk: b.talk, duration: null, kept: false });
  } catch (err) {
    return Response.json({ status: "error", error: "Transcription failed: " + (err.message || "unknown error") });
  } finally {
    try { await pipeline([["DEL", "txlock:" + id]]); } catch {}
  }
}

async function startAAI(url) {
  const body = { audio_url: url, speaker_labels: true };
  // set AAI_LANGUAGE (for example "hi" or "en") to skip language detection: faster, and often better for one language
  if (process.env.AAI_LANGUAGE) body.language_code = process.env.AAI_LANGUAGE; else body.language_detection = true;
  if (process.env.AAI_SPEECH_MODEL) body.speech_model = process.env.AAI_SPEECH_MODEL;
  const r = await fetch(`${AAI}/transcript`, { method: "POST", headers: H(), body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "AssemblyAI error");
  return j.id;
}

// The browser starts the transcription (POST) and then asks for the result every second or so (GET).
// No request waits for the whole transcription, so long calls never hit a server time limit.
export async function POST(req) {
  if (!roleOf(req)) return Response.json({ error: "locked" }, { status: 401 });
  try {
    const { url, lang } = await req.json();
    if (!url) return Response.json({ error: "Missing audio url" }, { status: 400 });
    const picked = String(lang || "auto").trim().toLowerCase();
    const known = GEM_LANGS[picked] || AAI_LANGS.includes(picked) ? picked : "";
    // an Indian language Google reads better: straight there, no AssemblyAI job needed
    if (GEM_LANGS[known]) {
      if (!configured()) return Response.json({ error: "The database is not set up" }, { status: 500 });
      const id = newId();
      await pipeline([["HSET", "tx", id, JSON.stringify({ url, t: Date.now(), engine: "gemini", lang: GEM_LANGS[known] })], ["ZADD", "tx_exp", String(Date.now() + DAY), id]]);
      return Response.json({ id, lang: known });
    }
    const aaiId = await startAAI(url);
    // "Auto": find the language while AssemblyAI works, so a normal Hindi call waits no longer than today
    const code = known || (await detectLang(url));
    // remembered for a day: it is either kept with the audit (keepDays > 0) or deleted after the script is made
    if (configured()) {
      const entry = { url, t: Date.now() };
      if (GEM_LANGS[code]) { entry.engine = "gemini"; entry.lang = GEM_LANGS[code]; }
      await pipeline([["HSET", "tx", aaiId, JSON.stringify(entry)], ["ZADD", "tx_exp", String(Date.now() + DAY), aaiId]]);
    }
    return Response.json({ id: aaiId, lang: code || null });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

async function cleanup(id) {
  try {
    if (!configured()) return;
    const [u] = await pipeline([["HGET", "tx", id]]);
    const e = parseEntry(u);
    if (e) { try { await del(e.url); } catch {} }
    await pipeline([["HDEL", "tx", id], ["ZREM", "tx_exp", id]]);
  } catch {}
}

async function keepDays() {
  try { const [m] = await pipeline([["GET", "mcfg3"]]); const c = parse(m) || {}; return c.keepDays == null ? 90 : Number(c.keepDays) || 0; } catch { return 90; }
}

export async function GET(req) {
  if (!roleOf(req)) return Response.json({ error: "locked" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return Response.json({ error: "Missing id" }, { status: 400 });
  try {
    if (configured()) {
      const [raw] = await pipeline([["HGET", "tx", id]]);
      const e = parseEntry(raw);
      // this call is in a language Google transcribes: AssemblyAI's half-finished job is simply dropped
      if (e && e.engine === "gemini") return await sttGet(id, e);
    }
    const p = await (await fetch(`${AAI}/transcript/${encodeURIComponent(id)}`, { headers: H() })).json();
    if (p.status === "completed") {
      const transcript = buildTranscript(p.utterances, p.text);
      // exact speech seconds per speaker, for the talk-time share
      const talk = {}; (p.utterances || []).forEach((u) => { const k = String(u.speaker || "?"); talk[k] = (talk[k] || 0) + Math.max(0, ((u.end || 0) - (u.start || 0)) / 1000); }); Object.keys(talk).forEach((k) => { talk[k] = Math.round(talk[k]); });
      const keep = configured() ? await keepDays() : 0;
      if (!transcript || transcript.length < 40) { await cleanup(id); return Response.json({ status: "error", error: "No speech found in the audio, or the audio is too short" }); }
      if (keep > 0) return Response.json({ status: "completed", transcript, talk, duration: p.audio_duration || null, kept: true });
      await cleanup(id); // keepDays = 0: the audio is deleted as soon as it is transcribed
      return Response.json({ status: "completed", transcript, talk, duration: p.audio_duration || null, kept: false });
    }
    if (p.status === "error") { await cleanup(id); return Response.json({ status: "error", error: p.error || "Transcription failed" }); }
    return Response.json({ status: p.status || "queued" });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}
