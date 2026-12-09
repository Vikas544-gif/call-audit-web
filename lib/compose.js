import { resolveAuto, norm } from "./filters";
import { openingDelay, firstAgentLine, fmtT } from "./transcript";
import { STRATS, STATUSES } from "./defaults";

const rd = (n) => Math.round(n * 10) / 10;

// Turns the AI answer into the audit record that is saved.
// Order: AI points -> opening delay penalty -> total %. Calibration is fixed at 0 and never applied.
export function composeAudit({ res, ag, file, meta, params, mcfg, transcript, ts, date }) {
  // scoring calibration is locked at 0 (owner rule): no lenient / stricter shift is applied, whatever is stored
  const sc = {};
  params.forEach((p) => {
    // "NA" = the agent had no fair chance (call cut, customer deferred, topic not applicable). Only accepted with a reason.
    const rawV = res.scores && res.scores[p.label];
    const why = String((res.naReasons && res.naReasons[p.label]) || "").replace(/\s+/g, " ").trim();
    if (/^(bod|n\/?a)$/i.test(String(rawV == null ? "" : rawV).trim()) && why) { sc[p.label] = { s: 0, max: 0, na: true, full: p.max, reason: why.slice(0, 200) }; return; }
    const raw = Number(rawV) || 0;
    sc[p.label] = { s: Math.max(0, Math.min(p.max, rd(raw))), max: p.max };
  });
  const mistakes = (Array.isArray(res.mistakes) ? res.mistakes : []).filter((m) => !(m && sc[m.parameter] && sc[m.parameter].na)).map((m) => ({ ...m }));

  let delay = null, penalty = 0;
  if (mcfg.delayOn !== false) {
    delay = openingDelay(transcript);
    const dp = params.find((p) => norm(p.label) === norm(mcfg.delayParam || "INTRODUCTION"));
    const grace = Number(mcfg.delaySec == null ? 10 : mcfg.delaySec);
    if (delay != null && dp && !sc[dp.label].na && delay > grace) {
      const before = sc[dp.label].s, after = Math.max(0, rd(before - (dp.max * Number(mcfg.delayPct == null ? 40 : mcfg.delayPct)) / 100));
      penalty = rd(before - after); sc[dp.label].s = after;
      const fa = firstAgentLine(transcript);
      mistakes.unshift({ parameter: dp.label, mistake: `Opening was delayed: the agent started speaking ${delay} seconds after the customer picked up`, at: fa ? fmtT(fa.t) : "", quote: fa ? fa.text : "", fix: `Greet and introduce yourself within ${grace} seconds of the customer picking up`, verified: true, auto: true });
    }
  }
  let s = 0, m = 0;
  Object.values(sc).forEach((v) => { s += v.s; m += v.max; });
  const naCount = Object.values(sc).filter((v) => v.na).length;
  const incomplete = !!res.callIncomplete || (!!meta.dropped && !meta.continued) || naCount > 3 || (naCount > 0 && !m);
  const incompleteReason = incomplete ? String((!meta.continued && meta.dropNote) || res.incompleteReason || "").replace(/\s+/g, " ").trim().slice(0, 200) || (meta.dropped && !meta.continued ? "Auditor marked the call as cut / dropped" : "") || (naCount > 3 ? naCount + " parameters not covered on this call" : "") : "";
  // talk-time share: exact per-speaker seconds from the transcription, agent side from agentSpeaker
  let talk = null;
  if (meta.talk && typeof meta.talk === "object") {
    const aSp = String(res.agentSpeaker || "").trim().toUpperCase().replace(/^SPEAKER\s+/, "");
    const tot = Object.values(meta.talk).reduce((x, v) => x + (Number(v) || 0), 0), agSec = Number(meta.talk[aSp]) || 0;
    if (aSp && tot > 0) { const ap = Math.round((agSec / tot) * 100); talk = { agent: ap, cust: 100 - ap }; }
  }
  const { scores, overall, strategy, callStatus, agentSpeaker, naReasons, callIncomplete, incompleteReason: _ir, ...rest } = res;
  return {
    ...rest, objections: (Array.isArray(res.objections) ? res.objections : []).map((o) => ({ objection: String((o && o.objection) || ""), catalog: o && o.catalog ? String(o.catalog).slice(0, 140) : "", handled: !!(o && o.handled), better: (o && o.better) || "", quote: String((o && o.quote) || "").slice(0, 300), reply: String((o && o.reply) || "").slice(0, 300) })), mistakes, aiMistakes: Array.isArray(res.aiMistakes) ? res.aiMistakes : [], sc, total: m ? Math.round((s / m) * 100) : 0, ...(naCount ? { naCount } : {}), ...(incomplete ? { incomplete: true, incompleteReason } : {}), ...(talk ? { talk } : {}),
    openingDelay: delay, delayPenalty: penalty, durationSec: meta.durationSec || null,
    rep: ag.name, center: ag.center, tl: ag.tl, oo: ag.oo || "", tenure: ag.tenure || "", file,
    customer: (meta.customer || "").trim(), contactId: (meta.contactId || "").trim(), type: meta.callType, src: (meta.src || "").trim(),
    auditor: (meta.auditor || "").trim(),
    strategy: resolveAuto(meta.strategy, STRATS, strategy, "No Strategy"), cstatus: resolveAuto(meta.cstatus, STATUSES, callStatus, "Follow-up"),
    ts, date,
  };
}


// Merges the per-call audits of one customer into a single combined audit.
// Every parameter keeps the average of the calls that covered it (a call where the
// topic never came up is BOD and drops out of that parameter's average), the
// headline score is the plain average of the per-call scores, and each list keeps
// its entries tagged with the call they came from.
export function mergeCallAudits(perCall, base) {
  const n = perCall.length, audits = perCall.map((p) => p.a), first = audits[0], last = audits[n - 1];
  const sc = {};
  Object.keys(first.sc || {}).forEach((k) => {
    const vs = audits.map((a) => a.sc && a.sc[k]).filter((v) => v && !v.na);
    const full = (first.sc[k] && (first.sc[k].full || first.sc[k].max)) || 0;
    if (!vs.length) { sc[k] = { s: 0, max: 0, na: true, full, reason: `Not covered on any of the ${n} calls` }; return; }
    sc[k] = { s: rd(vs.reduce((x, v) => x + v.s, 0) / vs.length), max: vs[0].max };
  });
  const tagAll = (key) => audits.flatMap((a, i) => (Array.isArray(a[key]) ? a[key] : []).map((x) => (typeof x === "string" ? `Call ${i + 1}: ${x}` : { ...x, call: i + 1 })));
  const totals = audits.map((a) => a.total);
  const total = Math.round(totals.reduce((x, t) => x + t, 0) / n);
  const naCount = Object.values(sc).filter((v) => v.na).length;
  const inc = audits.map((a, i) => (a.incomplete ? `Call ${i + 1}: ${a.incompleteReason || "cut / incomplete"}` : null)).filter(Boolean);
  const tw = audits.map((a) => (a.talk && a.durationSec ? { w: a.durationSec, agent: a.talk.agent } : null)).filter(Boolean);
  let talk = null;
  if (tw.length) { const ap = Math.round(tw.reduce((x, t) => x + t.agent * t.w, 0) / tw.reduce((x, t) => x + t.w, 0)); talk = { agent: ap, cust: 100 - ap }; }
  const { sc: _sc, total: _t, mistakes: _m, aiMistakes: _am, flags: _f, objections: _o, refusals: _r, strengths: _s2, missed: _mi, tips: _ti, naCount: _n, incomplete: _i, incompleteReason: _ir, talk: _tk, durationSec: _d, openingDelay: _od, delayPenalty: _dp, followup: _fu, ...rest } = last;
  return {
    ...rest, ...base, sc, total,
    perCall: perCall.map((p, i) => ({ file: p.file, total: totals[i] })),
    mistakes: tagAll("mistakes"), aiMistakes: tagAll("aiMistakes"), flags: tagAll("flags"), objections: tagAll("objections"), refusals: tagAll("refusals"),
    strengths: tagAll("strengths"), missed: tagAll("missed"), tips: tagAll("tips"),
    durationSec: audits.reduce((x, a) => x + (a.durationSec || 0), 0) || null,
    ...(naCount ? { naCount } : {}),
    ...(inc.length ? { incomplete: true, incompleteReason: inc.join(" | ").slice(0, 200) } : {}),
    ...(talk ? { talk } : {}),
    openingDelay: first.openingDelay, delayPenalty: first.delayPenalty,
  };
}
