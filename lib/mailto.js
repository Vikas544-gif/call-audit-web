// Mail button helper. It only builds a Gmail compose link (opens in a new tab with everything filled in).
// No email service, no SMTP, no cost. The user presses Send in Gmail.
import { api } from "../app/components/data";

const MAX_URL = 6000; // Gmail compose links work up to about 8000 characters
const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
export const WHO = { agent: "Agent", trainer: "Trainer", tl: "TL" };
export const emailFor = (info, who) => String((info && (who === "trainer" ? info.trainerEmail : who === "tl" ? info.tlEmail : info.email)) || "").trim();

const one = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); if (!n || t.length <= n) return t; const c = t.slice(0, n).replace(/\s+\S*$/, ""); return (c || t.slice(0, n)) + "..."; };
const num = (x) => (Math.round(x * 10) / 10).toString();

export function auditMailto(r, info, who, link, extra) {
  who = who || "agent";
  const to = extra && extra.to != null ? String(extra.to).trim() : emailFor(info, who);
  const date = String(r.date || "").split(",")[0] || new Date(r.ts || Date.now()).toLocaleDateString("en-GB");
  const day = r.ts ? new Date(r.ts).toLocaleDateString("en-CA") : date;
  const first = String(r.rep || "").trim().split(/\s+/)[0] || "";
  const subject = extra && extra.focus ? `Training request - ${r.rep || "Agent"} - ${date}` : `Call Audit - ${r.rep || "Agent"} - ${date}`;
  const tl = r.tl || (info && info.tl) || "";
  const centre = r.center || (info && info.center) || "";
  const score = Math.round(Number(r.total) || 0);

  const head = [who === "agent" ? `Hi ${first},` : "Hi,", ""];
  if (who !== "agent") head.push(`Here is the call audit of ${r.rep || "the agent"} for review.`, "");
  if (extra && extra.focus) {
    head.push("Please train " + (r.rep || "the agent") + " on these focus parameters:");
    extra.focus.forEach((f) => head.push("- " + f));
    if (extra.note && extra.note.trim()) head.push("", "Note: " + extra.note.trim().replace(/\s+/g, " "));
    head.push("");
  }
  const facts = [["Centre", centre], ["Officer", r.rep], ["Team leader", tl], ["Call date", day], ["Investor", r.customer], ["Call type", r.type], ["Status of call", r.cstatus || r.outcome]]
    .filter((x) => x[1]).map((x) => x[0] + ": " + x[1]);
  head.push(...facts, "", score + "%", "Total score", score + " / 100 Score");

  // parameter ratings out of 10, with one short remark taken from the audit's improvement points
  const sc = r.sc || {};
  const mist = (r.mistakes || []).filter((m) => m && (m.mistake || m.fix));
  const remarkOf = (k) => { const m = mist.find((x) => String(x.parameter || "").trim().toLowerCase() === k.trim().toLowerCase()); return m ? String(m.fix || m.mistake) : ""; };
  const strong = (r.strengths || []).filter(Boolean).slice(0, 4);
  const areasAll = mist.map((m) => (m.parameter ? m.parameter + ": " : "") + (m.fix || m.mistake));
  const tail = [];
  // trainer and TL mails carry 3 links: Trainer, TL and Agent. The agent mail has the agent link only.
  const lk = typeof link === "string" ? { agent: who === "agent" ? link : "", trainer: who !== "agent" ? link : "", tl: "" } : link || {};
  if (who === "agent") { if (lk.agent) tail.push("", "Please give your feedback here (1 minute):", lk.agent); }
  else {
    if (lk.trainer) tail.push("", "Link 1 - for the Trainer (confirm the training is done):", lk.trainer);
    if (lk.tl) tail.push("", "Link 2 - for the TL (confirm the training is done):", lk.tl);
    if (lk.agent) tail.push("", "Link 3 - for the Agent (feedback on the training):", lk.agent);
    if (!lk.trainer && !lk.agent) tail.push("", "(The links could not be created. Please try again.)");
  }
  tail.push("", "Regards,", r.auditor || "");

  const enc = (t) => encodeURIComponent(t.replace(LONE, "")).replace(/%0A/g, "%0D%0A").replace(/%0D%0D/g, "%0D");
  // level 0 = full, then shorter remarks, then no remarks, then a shorter summary and fewer points
  const body = (lvl) => {
    const m = [];
    if (r.summary) m.push("", "Call summary", lvl >= 3 ? one(r.summary, 220) : one(r.summary));
    const keys = Object.keys(sc);
    if (keys.length) {
      m.push("", "Parameter scores");
      keys.forEach((k) => {
        const v = sc[k] || {};
        const rate = v.max ? num((Number(v.s) / Number(v.max)) * 10) : num(Number(v.s) || 0);
        m.push(k + "  " + rate + "/10");
        const rm = lvl >= 2 ? "" : one(remarkOf(k), lvl === 0 ? 110 : 60);
        if (rm) m.push(rm);
      });
    }
    if (strong.length) { m.push("", "Strong points"); strong.forEach((x) => m.push("- " + (lvl >= 3 ? one(x, 90) : x))); }
    const areas = lvl >= 3 ? areasAll.slice(0, 3).map((x) => one(x, 110)) : areasAll.slice(0, 5);
    if (areas.length) { m.push("", "Areas of improvement"); areas.forEach((x) => m.push("- " + x)); }
    return [...head, ...m, ...tail].join("\r\n");
  };
  const build = (t) => "https://mail.google.com/mail/?view=cm&fs=1&tf=1&to=" + encodeURIComponent(to) + "&su=" + encodeURIComponent(subject) + "&body=" + enc(t);
  let lvl = 0, text = body(0), url = build(text);
  while (url.length > MAX_URL && lvl < 3) { lvl++; text = body(lvl); url = build(text); }
  return { to, url, text };
}

const go = (win, url) => { if (win && !win.closed) win.location.href = url; else window.open(url, "_blank") || (window.location.href = url); };

// creates (or finds) the feedback link of this audit, then opens Gmail in a new tab
export async function openAuditMail(r, info, who) {
  who = who || "agent";
  const to = emailFor(info, who);
  if (!to && !window.confirm("No " + WHO[who] + " email saved for " + (r.rep || "this agent") + ". Add it in Settings > Agents. Open a blank mail anyway?")) return;
  const win = window.open("", "_blank"); // opened right on the click so the browser does not block it
  let link = {};
  try {
    const res = await api("/api/feedback", { method: "POST", body: JSON.stringify({ action: "link", ts: r.ts }) });
    const j = await res.json();
    if (res.ok && j.id) link = { agent: window.location.origin + "/feedback.html?id=" + j.id + "&as=agent", trainer: window.location.origin + "/feedback.html?id=" + j.id + "&as=trainer", tl: window.location.origin + "/feedback.html?id=" + j.id + "&as=tl" };
  } catch {}
  go(win, auditMailto(r, info, who, link).url);
}

// "Send Draft": trainer mail with the chosen focus parameters and a note. Opens Gmail in a new tab, the user presses Send.
export async function openDraftMail(r, to, focus, note) {
  const win = window.open("", "_blank");
  let link = {};
  try {
    const res = await api("/api/feedback", { method: "POST", body: JSON.stringify({ action: "link", ts: r.ts }) });
    const j = await res.json();
    if (res.ok && j.id) link = { agent: window.location.origin + "/feedback.html?id=" + j.id + "&as=agent", trainer: window.location.origin + "/feedback.html?id=" + j.id + "&as=trainer", tl: window.location.origin + "/feedback.html?id=" + j.id + "&as=tl" };
  } catch {}
  go(win, auditMailto(r, null, "trainer", link, { to, focus, note }).url);
}
