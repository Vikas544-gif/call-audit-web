// Mail button helper. It only builds a mailto: link, so the user's own mail app opens with everything filled in.
// No email service, no SMTP, no cost. The user presses Send there.
import { api } from "../app/components/data";

const MAX_URL = 1900; // some mail apps (Outlook) drop longer links
const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
export const WHO = { agent: "Agent", trainer: "Trainer", tl: "TL" };
export const emailFor = (info, who) => String((info && (who === "trainer" ? info.trainerEmail : who === "tl" ? info.tlEmail : info.email)) || "").trim();

export function auditMailto(r, info, who, link) {
  who = who || "agent";
  const to = emailFor(info, who);
  const date = String(r.date || "").split(",")[0] || new Date(r.ts || Date.now()).toLocaleDateString("en-GB");
  const first = String(r.rep || "").trim().split(/\s+/)[0] || "";
  const subject = `Call Audit - ${r.rep || "Agent"} - ${date}`;
  const head = [who === "agent" ? `Hi ${first},` : "Hi,", ""];
  head.push(who === "agent" ? `Here is the audit of your call${r.customer ? " with " + r.customer : ""} on ${date}.` : `Here is the call audit of ${r.rep || "the agent"}${r.customer ? " (customer " + r.customer + ")" : ""} on ${date}.`, "");
  head.push(`Score: ${r.total}%${r.outcome ? "  |  Outcome: " + r.outcome : ""}`);
  const mid = [];
  if (r.summary) mid.push("", "Summary: " + String(r.summary).replace(/\s+/g, " ").trim());
  const good = (r.strengths || []).filter(Boolean).slice(0, 3);
  if (good.length) { mid.push("", "What went well:"); good.forEach((s) => mid.push("- " + s)); }
  const bad = (r.mistakes || []).filter((m) => m && (m.mistake || m.fix)).slice(0, 4);
  if (bad.length) { mid.push("", "To improve:"); bad.forEach((m) => mid.push("- " + (m.parameter ? m.parameter + ": " : "") + (m.fix || m.mistake))); }
  const tips = (r.tips || []).filter(Boolean).slice(0, 3);
  if (tips.length) { mid.push("", "Tips:"); tips.forEach((t) => mid.push("- " + t)); }
  const tail = [];
  if (link && who === "agent") tail.push("", "Please give your feedback here (1 minute):", link);
  if (link && who === "trainer") tail.push("", "Please confirm the training here:", link);
  tail.push("", "Regards,", r.auditor || "");
  const enc = (s) => encodeURIComponent(s.replace(LONE, "")).replace(/%0A/g, "%0D%0A").replace(/%0D%0D/g, "%0D");
  const build = (midLines) => "mailto:" + to + "?subject=" + encodeURIComponent(subject) + "&body=" + enc([...head, ...midLines, ...tail].join("\r\n"));
  // shorten only the middle (summary, points) until the link fits. The feedback link and the greeting always stay.
  let midText = mid.join("\r\n"), url = build(midText.split("\r\n"));
  while (url.length > MAX_URL && midText.length > 50) { midText = midText.slice(0, Math.floor(midText.length * 0.85)).replace(/\s+\S*$/, "") + "..."; url = build(midText.split("\r\n")); }
  return { to, url };
}

// creates (or finds) the feedback link of this audit, then opens the user's mail app
export async function openAuditMail(r, info, who) {
  who = who || "agent";
  const to = emailFor(info, who);
  if (!to && !window.confirm("No " + WHO[who] + " email saved for " + (r.rep || "this agent") + ". Add it in Settings > Agents. Open a blank mail anyway?")) return;
  let link = "";
  if (who !== "tl") {
    try {
      const res = await api("/api/feedback", { method: "POST", body: JSON.stringify({ action: "link", ts: r.ts }) });
      const j = await res.json();
      if (res.ok && j.id) link = window.location.origin + "/feedback.html?id=" + j.id + "&as=" + who;
    } catch {}
  }
  window.location.href = auditMailto(r, info, who, link).url;
}
