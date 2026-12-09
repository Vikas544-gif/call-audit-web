import { del } from "@vercel/blob";
import { configured, pipeline, roleOf } from "../../../lib/db";
import { buildTranscript } from "../../../lib/transcript";
import { parseEntry, DAY } from "../../../lib/audio";
import { parse } from "../../../lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const AAI = process.env.AAI_BASE || "https://api.assemblyai.com/v2";
const H = () => ({ authorization: process.env.ASSEMBLYAI_API_KEY, "content-type": "application/json" });

// The languages AssemblyAI's default model does not cover. For these the auditor picks the language on the
// Audit page, and the call goes to AssemblyAI's Universal-2 model (99 languages) with that language pinned.
// Nothing changes for Hindi, English, Marathi and Urdu: they keep exactly the request they send today.
const U2 = ["kn", "ta", "te", "ml", "bn", "gu", "pa", "or", "as"];

// The browser starts the transcription (POST) and then asks for the result every second or so (GET).
// No request waits for the whole transcription, so long calls never hit a server time limit.
export async function POST(req) {
  if (!roleOf(req)) return Response.json({ error: "locked" }, { status: 401 });
  try {
    const { url, lang } = await req.json();
    if (!url) return Response.json({ error: "Missing audio url" }, { status: 400 });
    const body = { audio_url: url, speaker_labels: true };
    const pick = String(lang || "").trim().toLowerCase();
    if (U2.includes(pick)) {
      body.language_code = pick;
      body.speech_models = ["universal-2"];
    } else if (process.env.AAI_LANGUAGE) body.language_code = process.env.AAI_LANGUAGE; else body.language_detection = true;
    if (process.env.AAI_SPEECH_MODEL) body.speech_model = process.env.AAI_SPEECH_MODEL;
    const r = await fetch(`${AAI}/transcript`, { method: "POST", headers: H(), body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || "AssemblyAI error");
    // remembered for a day: it is either kept with the audit (keepDays > 0) or deleted after the script is made
    if (configured()) await pipeline([["HSET", "tx", j.id, JSON.stringify({ url, t: Date.now() })], ["ZADD", "tx_exp", String(Date.now() + DAY), j.id]]);
    return Response.json({ id: j.id, lang: pick || null });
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
