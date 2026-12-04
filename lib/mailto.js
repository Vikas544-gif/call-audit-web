// Mail button helper. It only builds a Gmail compose link (opens in a new tab with everything filled in).
// No email service, no SMTP, no cost. The user presses Send in Gmail.
import { api } from "../app/components/data";

const MAX_URL = 6000; // Gmail compose links work up to about 8000 characters
const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
export const WHO = { agent: "Agent", trainer: "Trainer", tl: "TL" };
export const emailFor = (info, who) => String((info && (who === "trainer" ? info.trainerEmail : who === "tl" ? info.tlEmail : info.email)) || "").trim();

export function auditMailto(r, info, who, link, extra) {
  who = who || "agent";
  const to = extra && extra.to != null ? String(extra.to).trim() : emailFor(info, who);
  const date = String(r.date || "").split(",")[0] || new Date(r.ts || Date.now()).toLocaleDateString("en-GB");
  const first = String(r.rep || "").trim().split(/\s+/)[0] || "";
  const subject = extra && extra.focus ? `Training request - ${r.rep || "Agent"} - ${date}` : `Call Audit - ${r.rep || "Agent"} - ${date}`;
  const head = [who === "agent" ? `Hi ${first},` : "Hi,", ""];
  head.push(who === "agent" ? `Here is the audit of your call${r.customer ? " with " + r.customer : ""} on ${date}.` : `Here is the call audit of ${r.rep || "the agent"}${r.customer ? " (customer " + r.customer + ")" : ""} on ${date}.`, "");
  head.push(`Score: ${r.total}%${r.outcome ? "  |  Outcome: " + r.outcome : ""}`);
  if (extra && extra.focus) {
    head.push("", "Please train " + (r.rep || "the agent") + " on these focus parameters:");
    extra.focus.forEach((f) => head.push("- " + f));
    if (extra.note && extra.note.trim()) head.push("", "Note: " + extra.note.trim().replace(/\s+/g, " "));
  }
  const mid = [];
  if (r.summary) mid.push("", "Summary: " + String(r.summary).replace(/\s+/g, " ").trim());
  const good = (r.strengths || []).filter(Boolean).slice(0, 3);
  if (good.length) { mid.push("", "What went well:"); good.forEach((s) => mid.push("- " + s)); }
  const bad = (r.mistakes || []).filter((m) => m && (m.mistake || m.fix)).slice(0, 4);
  if (bad.length) { mid.push("", "To improve:"); bad.forEach((m) => mid.push("- " + (m.parameter ? m.parameter + ": " : "") + (m.fix || m.mistake))); }
  const tips = (r.tips || []).filter(Boolean).slice(0, 3);
  if (tips.length) { mid.push("", "Tips:"); tips.forEach((t) => mid.push("- " + t)); }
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
  const enc = (s) => encodeURIComponent(s.replace(LONE, "")).replace(/%0A/g, "%0D%0A").replace(/%0D%0D/g, "%0D");
  const build = (midLines) => "https://mail.google.com/mail/?view=cm&fs=1&tf=1&to=" + encodeURIComponent(to) + "&su=" + encodeURIComponent(subject) + "&body=" + enc([...head, ...midLines, ...tail].join("\r\n"));
  // shorten only the middle (summary, points) until the link fits. The feedback link and the greeting always stay.
  let midText = mid.join("\r\n"), url = build(midText.split("\r\n"));
  while (url.length > MAX_URL && midText.length > 50) { midText = midText.slice(0, Math.floor(midText.length * 0.85)).replace(/\s+\S*$/, "") + "..."; url = build(midText.split("\r\n")); }
  return { to, url };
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
