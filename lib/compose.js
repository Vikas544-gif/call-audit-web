import { resolveAuto, norm } from "./filters";
import { openingDelay, firstAgentLine, fmtT } from "./transcript";
import { STRATS, STATUSES } from "./defaults";

const rd = (n) => Math.round(n * 10) / 10;
const normM = (m) => (Array.isArray(m) ? m : []).filter((x) => x && x.statement).map((x) => ({ statement: String(x.statement), result: ["yes", "partial", "no"].includes(String(x.result).toLowerCase()) ? String(x.result).toLowerCase() : "no", evidence: x.evidence || "", verified: x.verified !== false }));

// Turns the AI answer into the audit record that is saved.
// Order: AI points -> calibration -> opening delay penalty -> total %.
export function composeAudit({ res, ag, file, meta, params, mcfg, transcript, ts, date }) {
  const calib = Number(mcfg.calib) || 0;
  const sc = {};
  params.forEach((p) => {
    // "NA" = the agent had no fair chance (call cut, customer deferred, topic not applicable). Only accepted with a reason.
    const rawV = res.scores && res.scores[p.label];
    const why = String((res.naReasons && res.naReasons[p.label]) || "").replace(/\s+/g, " ").trim();
    if (/^(bod|n\/?a)$/i.test(String(rawV == null ? "" : rawV).trim()) && why) { sc[p.label] = { s: 0, max: 0, na: true, full: p.max, reason: why.slice(0, 200) }; return; }
    const raw = Number(rawV) || 0;
    sc[p.label] = { s: Math.max(0, Math.min(p.max, rd(raw + (p.max * calib) / 100))), max: p.max };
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
    ...rest, objections: (Array.isArray(res.objections) ? res.objections : []).map((o) => ({ objection: String((o && o.objection) || ""), catalog: o && o.catalog ? String(o.catalog).slice(0, 140) : "", handled: !!(o && o.handled), better: (o && o.better) || "" })), mistakes, aiMistakes: Array.isArray(res.aiMistakes) ? res.aiMistakes : [], mandatory: normM(res.mandatory), sc, total: m ? Math.round((s / m) * 100) : 0, ...(naCount ? { naCount } : {}), ...(incomplete ? { incomplete: true, incompleteReason } : {}), ...(talk ? { talk } : {}),
    openingDelay: delay, delayPenalty: penalty, durationSec: meta.durationSec || null,
    rep: ag.name, center: ag.center, tl: ag.tl, oo: ag.oo || "", tenure: ag.tenure || "", file,
    customer: (meta.customer || "").trim(), contactId: (meta.contactId || "").trim(), type: meta.callType, src: (meta.src || "").trim(),
    auditor: (meta.auditor || "").trim(),
    strategy: resolveAuto(meta.strategy, STRATS, strategy, "No Strategy"), cstatus: resolveAuto(meta.cstatus, STATUSES, callStatus, "Follow-up"),
    ts, date,
  };
}
