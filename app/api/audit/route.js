import { authOf, roleOf, pipeline, parse, newId, CKEYS_KEY } from "../../../lib/db";
import { relabel, verifyAll, quoteFound } from "../../../lib/transcript";

export const dynamic = "force-dynamic";
// Vercel's free plan stops any request after 60 seconds, so no single request may run longer.
// Scoring therefore works like transcription: POST only starts a job, GET polls (and drives) it.
export const maxDuration = 60;

const GEM = process.env.GEMINI_BASE || "https://generativelanguage.googleapis.com/v1beta";
const BUDGET = Number(process.env.GEMINI_BUDGET_MS) || 45000; // one AI try must finish well inside 60s
const MAX_TRIES = Number(process.env.AUDIT_JOB_MAX_TRIES) || 12;
const LEASE = Number(process.env.AUDIT_JOB_LEASE_MS) || 70000;
// At most this many AI calls run at once across ALL users, so 10 people auditing together
// never stampede the free AI tier. Extra jobs simply wait their turn ("queued").
const MAX_FLIGHT = Number(process.env.AUDIT_MAX_FLIGHT) || 3;
const DAY = 24 * 3600 * 1000;

function buildPrompt(params, mand) {
  const shape = "{" + params.map((p) => `"${p.label}":0-${p.max}|"BOD"`).join(",") + "}";
  const list = params.map((p) => `- ${p.label} (max ${p.max})${p.q ? ": " + p.q : ""}`).join("\n");
  const ms = mand.length ? `\nMANDATORY STATEMENTS (result "yes", "partial" or "no"; "evidence" = the exact words from the script that prove it, or "" if none):\n${mand.map((m, i) => `${i + 1}. ${m}`).join("\n")}\nFor time-based statements (for example "within 3 minutes of call start") use the [mm:ss] times in the script.\n` : "";
  return `You are a senior quality auditor for Indian stock market / PMS / advisory / demat sales teams. You audit a sales call from its script.
The script has one line per speaker turn: "[mm:ss] Speaker A: words". It may be Hindi, English or Hinglish. The speaker names are only A, B, C: work out which speaker is the sales agent (the one who sells, introduces the company) and return it in "agentSpeaker" ("A", "B" ...). Use the [mm:ss] times for anything about timing, delays and dead air.
WRITE EVERY FIELD IN SIMPLE, CLEAR ENGLISH. The only exception is "quote": copy the exact words from the script in the original language, never translate it, never change it, keep it short (one sentence at most).

HOW TO SCORE each parameter (0 to its max points, whole or half points):
- 100% of max: done fully and well, with clear evidence in the script.
- about 70%: done, but incomplete or weak.
- about 40%: attempted but poor or partly wrong.
- 0: not done at all. Do not give marks for things that are not in the script.
Be strict and consistent. Use the description after the colon as what to look for.

BOD = BENEFIT OF DOUBT: give "BOD" instead of a number ONLY when the agent had NO fair chance to do that parameter, and explain it in "naReasons" (one short plain sentence per BOD parameter). A BOD parameter is left out of the score. Valid cases: (1) the call was cut or dropped before the topic came up; (2) the customer was unavailable, busy or asked to talk later; (3) the customer himself deferred or declined the topic, for example said "I am already on the website", "I will check later", "baad me dekhte hain", "website pe nahi aa sakta", "possible nahi hai", "mujhe website jamega hi nahi". If the customer clearly refuses a topic, that parameter is BOD even when the agent tried to persuade him and failed, so the agent could not walk through it; (4) the topic truly does not apply to this call. If the agent had the chance and skipped it, or did it badly, score it normally (0 if not done). Never use "BOD" to be generous or when unsure. If the whole call was cut or incomplete, set "callIncomplete" to true and give "incompleteReason".

DETECT A CUT OR INCOMPLETE CALL YOURSELF. Nobody tells you. Read how the call ends and decide: (a) the script stops abruptly: the LAST line ends in the middle of a word or sentence (for example "ठीक ह", "main aapko details bhej", "I will send you the deta"), or nobody says a goodbye / thanks / closing at the end. An agent who is still talking about next steps when the script ends was CUT OFF, even if the earlier part of the call went well. A cut at the very end still counts: callIncomplete is true and every topic the agent never reached (for example urgency, the closing / template remark, a firm next step) is BOD; (b) the customer or agent says things like "hello hello", "awaz nahi aa rahi", "line cut ho rahi hai", "network issue", or one side stops answering; (c) the call is very short for what it needed to cover (for example under 3 minutes with many topics never reached). If so, the topics that were never reached, because the call ended, are BOD with a reason such as "Call got cut before the agent reached this topic", and "callIncomplete" is true. Do the same per topic when the customer defers it ("baad me dekhte hain", "abhi busy hun"). Judge each parameter on its own: a topic the agent covered is scored normally, and a topic the agent had time for but skipped is scored 0, never BOD. If the agent STARTED a topic at all, even briefly, score what was done (low if weak). BOD is only for topics the agent never got to start. A call that ends normally (the customer agrees to a next step, or the agent closes properly) is complete: no BOD just because a topic was short.

EVIDENCE RULES: every item in "mistakes", "aiMistakes" and "flags" must have a "quote" that really exists in the script, and "at" = the [mm:ss] time of that line. Never invent a quote or a fact. If nothing is wrong, return an empty list. Put the most important items first. Keep every sentence short.

Return ONLY valid JSON (no markdown) in exactly this shape:
{"agentSpeaker":"A"|"B"|"unknown","outcome":"Likely Sale"|"Warm Lead"|"Lost","summary":"2 short lines","why":"the main reason the sale did or did not happen",
"strategy":"No Strategy"|"5 in 5"|"Combo"|"MPO","callStatus":"Follow-up"|"Interested"|"Not Interested"|"Not Connected",
"scores":${shape},"naReasons":{"PARAMETER NAME":"why the agent had no fair chance (only for BOD parameters, otherwise leave {})"},"callIncomplete":false,"incompleteReason":"","refusals":[{"parameter":"exact parameter name","quote":"the customer's exact words","at":"mm:ss","reason":"short plain English"}],
"mistakes":[{"parameter":"exact parameter name from the list","mistake":"","at":"mm:ss","quote":"","fix":"what to say instead"}],
"aiMistakes":[{"category":"short label","severity":"High"|"Medium"|"Low","mistake":"","at":"mm:ss","quote":"","why":"why it hurts the sale or the customer","fix":""}],
"mandatory":[{"statement":"exact statement text","result":"yes"|"partial"|"no","evidence":""}],
"flags":[{"issue":"compliance problem","severity":"High"|"Medium"|"Low","at":"mm:ss","quote":"","fix":""}],
"strengths":[""],"objections":[{"objection":"","handled":true,"better":""}],"missed":[""],"tips":[""]}
"refusals" = every parameter whose topic the CUSTOMER himself refused, declined or deferred (for example "website pe nahi aa sakta", "mujhe website jamega hi nahi", "baad me dekhte hain"), with his exact words. Such a parameter must be "BOD" in "scores" (also when the agent tried to persuade him). Empty list if the customer refused nothing.
Limits: at most 8 mistakes, 8 aiMistakes, 5 flags, 4 strengths, 5 objections, 4 missed, 5 tips.
Every parameter that scores below 60% of its max (not the BOD ones) must have at least one entry in "mistakes" with that parameter's name.
"aiMistakes" are mistakes you notice anywhere in the call that are NOT limited to the parameters: wrong or misleading information, guaranteed or assured returns, rudeness or poor tone, interrupting the customer, long silence or dead air, not answering a question, pressure selling, false urgency, not confirming details, a weak closing, unprofessional language, wrong product facts. "strategy" = the main strategy pitched ("No Strategy" if none). "callStatus" = how the call ended: "Interested" (agreed or clear interest), "Follow-up" (callback or follow-up fixed, or wants time), "Not Interested", "Not Connected" (no real conversation).
Check compliance carefully: guaranteed or assured returns, fixed profit claims, tips from operators, hiding risk, pressure selling, misleading past performance, asking for OTP or passwords.
PARAMETERS:
${list}
${ms}`;
}

// One bounded AI try. Never lets the request run past BUDGET, so Vercel always gets a JSON answer.
async function askGeminiOnce(prompt, model, variant, budgetMs, key) {
  const gc = { responseMimeType: "application/json", maxOutputTokens: 7000, temperature: 0.2 };
  if (variant) gc.thinkingConfig = variant;
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), budgetMs || BUDGET);
  try {
    const gr = await fetch(`${GEM}/models/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key || process.env.GEMINI_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: gc }),
      signal: ctrl.signal,
    });
    const gj = await gr.json().catch(() => null);
    if (!gr.ok) {
      const e = new Error((gj && gj.error && gj.error.message) || "Gemini error " + gr.status);
      if (gr.status === 429 || gr.status >= 500) e.transient = true; // busy AI: wait and retry, never counts as a failed try
      throw e;
    }
    return gj;
  } catch (e) {
    if (e.name === "AbortError") { const t = new Error("The AI took too long for this call"); t.transient = true; throw t; }
    throw e;
  } finally {
    clearTimeout(to);
  }
}

// Backup AIs (free tiers, OpenAI-compatible). When Gemini is busy, each of these is tried in turn.
// A provider joins the chain only when its key is set in Vercel env - no key, no calls.
function backups(ck) {
  const b = [];
  // this centre's own free keys go first (a centre key never pays for another centre)
  ordered(ck, "groq").slice(0, 4).forEach((k) => b.push({ name: "Groq(own/pool)", base: "https://api.groq.com/openai/v1", key: k, model: process.env.GROQ_MODEL || "openai/gpt-oss-120b" }));
  ordered(ck, "openrouter").slice(0, 4).forEach((k) => b.push({ name: "OpenRouter(own/pool)", base: "https://openrouter.ai/api/v1", key: k, model: process.env.OPENROUTER_MODEL || "openai/gpt-oss-120b:free" }));
  if (process.env.GROQ_API_KEY) b.push({ name: "Groq", base: process.env.GROQ_BASE || "https://api.groq.com/openai/v1", key: process.env.GROQ_API_KEY, model: process.env.GROQ_MODEL || "openai/gpt-oss-120b" });
  if (process.env.OPENROUTER_API_KEY) b.push({ name: "OpenRouter", base: process.env.OPENROUTER_BASE || "https://openrouter.ai/api/v1", key: process.env.OPENROUTER_API_KEY, model: process.env.OPENROUTER_MODEL || "openai/gpt-oss-120b:free" });
  if (process.env.MISTRAL_API_KEY) b.push({ name: "Mistral", base: process.env.MISTRAL_BASE || "https://api.mistral.ai/v1", key: process.env.MISTRAL_API_KEY, model: process.env.MISTRAL_MODEL || "mistral-small-latest" });
  return b;
}
async function askBackupOnce(p, prompt, budgetMs) {
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), Math.max(8000, budgetMs));
  try {
    const gr = await fetch(`${p.base}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${p.key}`, "content-type": "application/json" },
      body: JSON.stringify({ model: p.model, temperature: 0.2, max_tokens: 7000, response_format: { type: "json_object" }, messages: [{ role: "user", content: prompt }] }),
      signal: ctrl.signal,
    });
    const gj = await gr.json().catch(() => null);
    if (!gr.ok) {
      const e = new Error(`${p.name}: ` + ((gj && gj.error && (gj.error.message || gj.error)) || "error " + gr.status));
      if (gr.status === 429 || gr.status >= 500) e.transient = true;
      throw e;
    }
    const ch = gj.choices && gj.choices[0];
    return { text: (ch && ch.message && ch.message.content) || "", finish: ch && ch.finish_reason === "length" ? "MAX_TOKENS" : null };
  } catch (e) {
    if (e.name === "AbortError") { const t = new Error(`${p.name} took too long`); t.transient = true; throw t; }
    throw e;
  } finally {
    clearTimeout(to);
  }
}

// Each failed try moves to the next model/thinking combination, then starts over.
function plan() {
  const models = [process.env.GEMINI_MODEL || "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"]; // lite has the biggest free quota: the reliable workhorse

  const mode = process.env.GEMINI_THINKING || "low";
  const variants = mode === "default" ? [null] : mode === "off" ? [{ thinkingBudget: 0 }, null] : [{ thinkingLevel: "low" }, { thinkingBudget: 0 }, null];
  const out = [];
  models.forEach((m) => variants.forEach((v) => out.push({ model: m, variant: v })));
  return out;
}

async function finishJob(id, job, result, script) {
  await pipeline([
    ["HSET", "ajobs", id, JSON.stringify({ ...job, status: "done", result, script })],
    ["ZADD", "ajobs_exp", String(Date.now() + DAY), id],
  ]);
}

async function cleanOld() {
  if (Math.random() > 0.2) return;
  try {
    const [ids] = await pipeline([["ZRANGEBYSCORE", "ajobs_exp", "-inf", String(Date.now())]]);
    if (ids && ids.length) await pipeline([["HDEL", "ajobs", ...ids.map(String)], ["ZREM", "ajobs_exp", ...ids.map(String)]]);
  } catch {}
}

// Earlier audited calls of the SAME customer (contact ID first, then the normalized name), oldest last-3.
async function prevCalls(customer, contactId) {
  const cid = String(contactId || "").trim().toLowerCase();
  const nm = String(customer || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!cid && !nm) return [];
  try {
    const [flat] = await pipeline([["HGETALL", "audits"]]);
    const out = [];
    for (let i = 1; i < (flat || []).length; i += 2) {
      const a = parse(flat[i]);
      if (!a || !a.ts) continue;
      const k1 = String(a.contactId || "").trim().toLowerCase();
      const k2 = String(a.customer || "").trim().toLowerCase().replace(/\s+/g, " ");
      if ((cid && k1 === cid) || (!cid && nm && k2 === nm)) out.push(a);
    }
    out.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    return out.slice(-3);
  } catch { return []; }
}

// ---- SECOND LOOK at the low scores (so a BOD never depends on the luck of one AI answer) ----
// Parameters the first pass scored 0 or very low get one narrow question: did the agent have a fair chance?
// A BOD from this check is accepted only when it quotes real words from the script (customer refusal / the cut ending).
const REVIEW_PCT = 25;
function reviewCandidates(result, plist) {
  const out = [];
  (plist || []).forEach((p) => {
    const v = result && result.scores ? result.scores[p.label] : undefined;
    if (v == null || /^(bod|n\/?a)$/i.test(String(v).trim())) return;
    const n = Number(v);
    if (!isFinite(n) || !p.max) return;
    if ((n / p.max) * 100 <= REVIEW_PCT) out.push(p.label);
  });
  return out;
}
function buildReviewPrompt(cands, plist, result, transcript) {
  const list = cands.map((l) => { const p = (plist || []).find((x) => x.label === l) || {}; return `- ${l}${p.q ? ": " + p.q : ""}`; }).join("\n");
  const lastLines = String(transcript).trim().split("\n").slice(-3).join("\n");
  return `You are double-checking the audit of an Indian stock market sales call. The first pass gave the parameters below a score of 0 or very low. For EACH one, decide only one thing: did the agent have a FAIR CHANCE to do it?
Answer "BOD" (benefit of doubt) when ONE of these is true:
1. The customer refused, declined or deferred the topic in his own words (for example "website pe nahi aa sakta", "possible nahi hai", "mujhe website jamega hi nahi", "baad me dekhte hain", "abhi busy hun"). This is BOD even when the agent then tried to persuade him and failed, because the agent could not walk him through it.
2. The call was cut or ended before the agent got to the topic: the script stops in the middle of a word or sentence, or has no closing, and the agent never started the topic. This applies only to topics that normally come LATE in a call (website walkthrough, urgency, call remarks / templates / closing, next step). Do NOT use it for a topic the agent could have raised at any time during the minutes he had (for example market updates, profiling, rapport, strategy pitch, objections): if he never raised it, answer SCORE even though the call was cut at the end.
3. The topic truly does not apply to this call.
Answer "SCORE" when the agent had the chance and skipped it, or started the topic and did it badly. Never answer BOD to be generous or when unsure.
A "BOD" answer MUST include "quote": the exact words copied from the script that prove it (the customer's refusal line, or the last line of the script when the call was cut), in the original language, never translated, one sentence at most, and "at": its [mm:ss] time. It also needs "reason": one short plain English sentence.
The first pass said the call ${result && result.callIncomplete ? "WAS cut or incomplete" : "was complete"}${result && result.incompleteReason ? " (" + String(result.incompleteReason).slice(0, 150) + ")" : ""}.
Last lines of the script:
${lastLines}

PARAMETERS TO CHECK:
${list}

Return ONLY valid JSON: {"reviews":[{"parameter":"exact parameter name","decision":"BOD"|"SCORE","reason":"","quote":"","at":"mm:ss"}]}

SCRIPT:
${String(transcript).slice(0, 150000)}`;
}
function applyReview(result, rv, cands, transcript) {
  const out = { ...result, scores: { ...(result.scores || {}) }, naReasons: { ...(result.naReasons || {}) } };
  const rows = rv && Array.isArray(rv.reviews) ? rv.reviews : [];
  const changed = [];
  cands.forEach((label) => {
    const r = rows.find((x) => x && String(x.parameter || "").trim().toLowerCase() === label.trim().toLowerCase());
    if (!r || !/^bod$/i.test(String(r.decision || "").trim())) return;
    const why = String(r.reason || "").replace(/\s+/g, " ").trim();
    const q = String(r.quote || "").trim();
    if (!why || q.length < 6 || !quoteFound(transcript, q)) return; // no proof from the script: stays scored
    out.scores[label] = "BOD";
    out.naReasons[label] = why.slice(0, 200);
    changed.push(label);
  });
  if (changed.length) {
    out.mistakes = (Array.isArray(out.mistakes) ? out.mistakes : []).filter((m) => !(m && changed.includes(m.parameter)));
    out.bodReviewed = changed;
  }
  return out;
}

// Free fix, no extra AI call: topics the customer refused (listed by the first pass with his exact words) become BOD when the quote is real.
function applyRefusals(result, transcript) {
  const rows = Array.isArray(result && result.refusals) ? result.refusals : [];
  if (!rows.length) return result;
  const out = { ...result, scores: { ...(result.scores || {}) }, naReasons: { ...(result.naReasons || {}) } };
  const changed = [];
  rows.forEach((r) => {
    const label = Object.keys(out.scores).find((k) => k.trim().toLowerCase() === String((r && r.parameter) || "").trim().toLowerCase());
    if (!label || /^(bod|n\/?a)$/i.test(String(out.scores[label]).trim())) return;
    const q = String(r.quote || "").trim();
    if (q.length < 6 || !quoteFound(transcript, q)) return;
    out.scores[label] = "BOD";
    out.naReasons[label] = String(r.reason || "The customer refused or deferred this topic.").replace(/\s+/g, " ").trim().slice(0, 200);
    changed.push(label);
  });
  if (changed.length) {
    out.mistakes = (Array.isArray(out.mistakes) ? out.mistakes : []).filter((m) => !(m && changed.includes(m.parameter)));
    out.bodReviewed = [...(out.bodReviewed || []), ...changed];
  }
  return out;
}
// The second look runs ONLY when it can matter: a low score is left AND the call looks cut or a customer refusal phrase appears.
const REFUSAL_RE = /(नहीं आ सक|नहीं कर सक|नहीं हो पाए|जमेगा ही नहीं|अभी नहीं|बाद में|बाद मे|मना|nahi aa sak|possible nahi|nahi ho paye|jamega hi nahi|abhi nahi|baad me|busy|not possible)/i;
function looksCut(transcript) {
  const L = String(transcript).trim().split("\n").filter(Boolean);
  const last = (L[L.length - 1] || "").replace(/^\[\d+:\d{2}\]\s+[^:]{1,30}:\s*/, "").trim();
  return !!last && !/[।.?!"”')]$/.test(last) && !/(thank|धन्यवाद|शुक्रिया|bye|नमस्ते|ok sir|ठीक है सर)\W*$/i.test(last);
}
const needSecondLook = (cands, result, transcript) => cands.length > 0 && (!!result.callIncomplete || looksCut(transcript) || REFUSAL_RE.test(transcript));

// One AI answer (Gemini first, backups when Gemini is busy). Returns { text, finish }.
async function centreKeys(center) {
  try {
    const [raw] = await pipeline([["GET", CKEYS_KEY]]); const o = parse(raw) || {};
    const k = center ? Object.keys(o).find((c) => c !== "*" && c.trim().toLowerCase() === String(center).trim().toLowerCase()) : null;
    return { own: k ? o[k] || [] : [], pool: o["*"] || [] };
  } catch { return { own: [], pool: [] }; }
}
// shared key pool: keys are used round-robin; a key that just hit its limit rests for 90 s
const cool = new Map(); let rr = 0;
const rest = (k) => { if (k) cool.set(k, Date.now() + 90000); };
const usable = (k) => !(cool.get(k) > Date.now());
function ordered(ck, prov) {
  const own = ((ck && ck.own) || []).filter((x) => x.p === prov).map((x) => x.k);
  const pool = ((ck && ck.pool) || []).filter((x) => x.p === prov).map((x) => x.k);
  const n = pool.length, rot = n ? pool.map((_, i) => pool[(rr + i) % n]) : [];
  if (n) rr = (rr + 1) % n;
  const all = [...own, ...rot];
  return [...all.filter(usable), ...all.filter((k) => !usable(k))];
}
async function aiText(prompt, step, ck) {
  const t0 = Date.now();
  try {
    // this centre's own Gemini key(s) first; when they are busy the shared key is used
    let gj, ge = null;
    const gkeys = [...ordered(ck, "gemini").slice(0, 6), null];
    for (const gk of gkeys) {
      try { gj = await askGeminiOnce(prompt, step.model, step.variant, gk ? 30000 : undefined, gk); ge = null; break; }
      catch (e) { ge = e; if (gk && e.transient) rest(gk); if (!e.transient || Date.now() - t0 > 30000) break; }
    }
    if (ge) throw ge;
    const cand = gj.candidates && gj.candidates[0];
    return { text: ((cand && cand.content && cand.content.parts) || []).map((p) => p.text || "").join("").replace(/```json|```/g, ""), finish: cand && cand.finishReason };
  } catch (e1) {
    let bErr = null;
    if (e1.transient) {
      for (const p of backups(ck)) {
        const left = 55000 - (Date.now() - t0);
        if (left < 12000) break;
        try {
          const g2 = await askBackupOnce(p, prompt, left);
          return { text: String(g2.text || "").replace(/```json|```/g, ""), finish: g2.finish };
        } catch (e2) { bErr = e2; if (e2.transient) rest(p.key); }
      }
    }
    if (bErr) e1.message = e1.message + " | backup AI also busy: " + bErr.message;
    throw e1;
  }
}

async function finalizeJob(id, job, result) {
  const script = relabel(job.transcript, result.agentSpeaker);
  const verified = verifyAll(result, script);
  const { refusals: _rf, ...vclean } = verified;
  const merged = job.followup ? { ...vclean, followup: job.followup } : vclean;
  await finishJob(id, job, merged, script);
  await pipeline([["HDEL", "aflight", id]]);
  return Response.json({ status: "completed", result: merged, transcript: script, timing: job.timing });
}

export async function POST(req) {
  const au = await authOf(req);
  if (!au) return Response.json({ error: "locked" }, { status: 401 });
  try {
    const { transcript, callType, params, mand, customer, contactId, combined, dropped, dropNote, durationSec } = await req.json();
    if (!transcript || transcript.length < 40) throw new Error("The call script is empty");
    const plist = Array.isArray(params) && params.length ? params : [{ label: "OVERALL", max: 10 }];
    const mlist = Array.isArray(mand) ? mand.filter(Boolean).slice(0, 30) : [];
    const isComb = !!(combined && combined.count > 1);
    // combined audits hold several calls, so the usual 1-call caps would cut them off
    const cap = isComb ? 350000 : 100000, keepT = isComb ? 450000 : 150000;
    const id = newId();
    // a repeat call to the same customer is scored as a follow-up: the AI gets the earlier calls'
    // context and must not expect a fresh greeting/introduction (the relationship already exists)
    const prev = await prevCalls(customer, contactId);
    const followup = prev.length ? { n: prev.length + 1, prev: prev.map((a) => ({ ts: a.ts, date: (a.date || "").split(",")[0], total: a.total, outcome: a.outcome || "" })) } : null;
    const fu = !prev.length ? "" : `
IMPORTANT - THIS IS FOLLOW-UP CALL #${prev.length + 1} TO THE SAME CUSTOMER. Earlier call(s) with them:
${prev.map((a, i) => `${i + 1}. ${(a.date || "").split(",")[0]}: score ${a.total}%, outcome ${a.outcome || "-"}. Summary: ${String(a.summary || "").replace(/\s+/g, " ").slice(0, 300)}`).join("\n")}
The agent and the customer already know each other. Score every opening/greeting/introduction parameter for a FOLLOW-UP call: a short warm reconnect earns full marks. Never expect a fresh self-introduction or company introduction, and never list a missing fresh opening as a mistake.
`;
    const ch = !isComb ? "" : `
IMPORTANT - THIS SCRIPT CONTAINS ${combined.count} SEPARATE CALLS BETWEEN THE SAME AGENT AND THE SAME CUSTOMER, IN TIME ORDER (CALL 1 is the first contact). Judge them as ONE continuous relationship and give ONE overall assessment across all the calls together. Calls after CALL 1 are follow-ups: the agent and the customer already know each other, so never expect a fresh greeting or self/company introduction on a later call, and never list a missing fresh opening on a later call as a mistake. Whenever you mention a mistake, quote, strength or tip, say which call it belongs to (CALL 1, CALL 2, ...).
`;
    const dr = !dropped ? "" : isComb ? `
IMPORTANT - THE AUDITOR REPORTS THAT THE FIRST CALL WAS CUT OR DROPPED${dropNote ? ' (auditor note: "' + String(dropNote).replace(/\s+/g, " ").slice(0, 200) + '")' : ""} AND THE LATER CALL(S) IN THIS SCRIPT ARE THE AGENT'S CONTINUATION. Judge the calls together as one conversation: a topic the agent covered in the continuation counts as covered. Give "BOD" (with a reason in "naReasons") only to a parameter that nobody had a fair chance to cover even across all the calls.
` : `
IMPORTANT - THE AUDITOR REPORTS THAT THIS CALL WAS CUT OR DROPPED${dropNote ? ' (auditor note: "' + String(dropNote).replace(/\s+/g, " ").slice(0, 200) + '")' : ""}. Score what the agent actually covered. Give "BOD" (with a reason in "naReasons") to every parameter the agent had no chance to cover because the call ended, and set "callIncomplete" to true. A parameter the agent could have covered earlier in the call but skipped is still scored normally.
`;
    const lastLines = String(transcript).trim().split("\n").slice(-3).join("\n");
    const job = {
      status: "running", center: au.center || "", tries: 0, lease: 0, made: Date.now(), followup, plist: plist.map((p) => ({ label: p.label, max: p.max, q: p.q || "" })),
      // ~100k chars covers a full 1-hour call with timestamps; Gemini and the backups all take far more
      prompt: `${buildPrompt(plist, mlist)}\n${fu}${ch}${dr}\nEND-OF-CALL CHECK. These are the last lines of the script. Decide if the call ended normally or was cut off (see the rules above):\n${lastLines}\n\nCall type: ${callType}${Number(durationSec) > 0 ? `\nCall length: ${Math.floor(Number(durationSec) / 60)} min ${Math.round(Number(durationSec) % 60)} s` : ""}\n\nSCRIPT:\n${String(transcript).slice(0, cap)}`,
      transcript: String(transcript).slice(0, keepT),
    };
    await pipeline([["HSET", "ajobs", id, JSON.stringify(job)], ["ZADD", "ajobs_exp", String(Date.now() + DAY), id]]);
    await cleanOld();
    return Response.json({ id });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

export async function GET(req) {
  const au = await authOf(req);
  if (!au) return Response.json({ error: "locked" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return Response.json({ error: "Missing job id" }, { status: 400 });
  try {
    const [raw] = await pipeline([["HGET", "ajobs", id]]);
    const job = parse(raw);
    if (job && au.role === "center" && String(job.center || "").toLowerCase() !== String(au.center).toLowerCase()) return Response.json({ error: "not allowed" }, { status: 403 });
    if (!job) return Response.json({ error: "This audit job was not found (it may have expired). Please run it again." }, { status: 404 });
    // finished jobs stay until they expire (a day), so a lost network answer can simply be asked for again
    if (job.status === "done") {
      return Response.json({ status: "completed", result: job.result, transcript: job.script });
    }
    if (job.status === "error") return Response.json({ status: "error", error: job.error }, { status: 500 });
    const prog = { tries: job.tries, lastErr: job.lastErr || null };
    // another request is working on it right now
    if (job.lease && Date.now() - job.lease < LEASE) return Response.json({ status: "running", ...prog });
    // the AI said it is busy: wait out the cooldown before the next try (does not burn a try)
    if (job.cool && Date.now() < job.cool) return Response.json({ status: "running", waiting: true, ...prog });

    // global gate: only MAX_FLIGHT AI calls in flight across every user
    // (HGETALL answers a flat [field, value, field, value...] list, not JSON - parse it by hand)
    const [flightRaw] = await pipeline([["HGETALL", "aflight"]]);
    const flight = {};
    for (let i = 1; i < (flightRaw || []).length; i += 2) flight[String(flightRaw[i - 1])] = Number(flightRaw[i]);
    const nowF = Date.now();
    const alive = Object.entries(flight).filter(([, v]) => Number(v) > nowF);
    const stale = Object.keys(flight).filter((k) => !(Number(flight[k]) > nowF));
    if (alive.length >= MAX_FLIGHT && !flight[id]) {
      if (stale.length) await pipeline([["HDEL", "aflight", ...stale]]); // tidy while we are here
      return Response.json({ status: "queued", ...prog });
    }

    // take the job, claim a flight slot, and make ONE bounded try
    job.lease = Date.now();
    await pipeline([
      ["HSET", "ajobs", id, JSON.stringify(job)],
      ["HSET", "aflight", id, String(Date.now() + LEASE)],
      ...(stale.length ? [["HDEL", "aflight", ...stale]] : []),
    ]);
    const ck = await centreKeys(job.center);
    const steps = plan();
    // skips rotate the model on busy/quota errors, so one exhausted model never blocks the rest
    const step = steps[(job.tries + (job.skips || 0)) % steps.length];
    try {
      const t0 = Date.now();
      const { text, finish } = await aiText(job.prompt, step, ck);
      const m = text.match(/\{[\s\S]*\}/);
      if (!m) throw new Error("The AI gave no answer, please try again");
      let result;
      try { result = JSON.parse(m[0]); } catch { throw new Error(finish === "MAX_TOKENS" ? "The AI answer was cut off (very long call). Please try again." : "The AI answer was not readable, please try again"); }
      const tFirst = Date.now() - t0;
      result = applyRefusals(result, job.transcript);
      let tReview = 0;
      const cands = reviewCandidates(result, job.plist);
      // optional second look: only when it can matter, only if there is time, hard 14s limit, never blocks the audit
      if (needSecondLook(cands, result, job.transcript) && tFirst < 22000) {
        const t1 = Date.now();
        try {
          const lite = plan().filter((x) => /lite/.test(x.model))[0] || step;
          const gj = await askGeminiOnce(buildReviewPrompt(cands, job.plist, result, job.transcript), lite.model, { thinkingBudget: 0 }, 14000, ordered(ck, "gemini")[0]);
          const cd = gj.candidates && gj.candidates[0];
          const rt = ((cd && cd.content && cd.content.parts) || []).map((p) => p.text || "").join("").replace(/```json|```/g, "");
          const m2 = rt.match(/\{[\s\S]*\}/);
          if (m2) result = applyReview(result, JSON.parse(m2[0]), cands, job.transcript);
        } catch {}
        tReview = Date.now() - t1;
      }
      job.timing = { firstMs: tFirst, reviewMs: tReview };
      return await finalizeJob(id, job, result);
    } catch (e) {
      await pipeline([["HDEL", "aflight", id]]);
      job.lease = 0; // this try is over: let the next poll retry as soon as the cooldown allows
      job.lastErr = e.message;
      if (e.transient) {
        // busy/slow AI: cool down 15-45s and let the next poll retry; tries are not burned
        job.cool = Date.now() + 15000 + Math.floor(Math.random() * 30000);
        job.skips = (job.skips || 0) + 1;
      } else {
        job.tries += 1;
        if (job.tries >= MAX_TRIES) {
          job.status = "error";
          job.error = `The AI could not score this call after ${MAX_TRIES} tries (last error: ${job.lastErr}). Please try again in a few minutes.`;
        }
      }
      await pipeline([["HSET", "ajobs", id, JSON.stringify(job)]]);
      if (job.status === "error") return Response.json({ status: "error", error: job.error }, { status: 500 });
      return Response.json({ status: "running", tries: job.tries, lastErr: job.lastErr });
    }
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}
