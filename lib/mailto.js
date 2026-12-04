// Mail button helper. It only builds a Gmail compose link (opens in a new tab with everything filled in).
// No email service, no SMTP, no cost. The user presses Send in Gmail.
import { api } from "../app/components/data";

const MAX_OUTLOOK = 2000; // classic Outlook (Windows) cuts mailto links near 2000 characters
const MAX_URL = 6000; // Gmail compose links work up to about 8000 characters
const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
export const WHO = { agent: "Agent", trainer: "Trainer", tl: "TL" };
export const emailFor = (info, who) => String((info && (who === "trainer" ? info.trainerEmail : who === "tl" ? info.tlEmail : info.email)) || "").trim();

const one = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); if (!n || t.length <= n) return t; const c = t.slice(0, n).replace(/\s+\S*$/, ""); return (c || t.slice(0, n)) + "..."; };
const num = (x) => (Math.round(x * 10) / 10).toString();

export function auditMailto(r, info, who, link, extra, kind) {
  who = who || "agent";
  kind = kind || "gmail";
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

  // parameter ratings in percent, with one short remark taken from the audit's improvement points
  const sc = r.sc || {};
  const mist = (r.mistakes || []).filter((m) => m && (m.mistake || m.fix));
  const remarkOf = (k) => { const m = mist.find((x) => String(x.parameter || "").trim().toLowerCase() === k.trim().toLowerCase()); return m ? String(m.fix || m.mistake) : ""; };
  const strongAll = (r.strengths || []).filter(Boolean);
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
    if (r.summary) m.push("", "Call summary", lvl >= 5 ? one(r.summary, 90) : lvl >= 4 ? one(r.summary, 150) : lvl >= 3 ? one(r.summary, 220) : one(r.summary));
    const keys = Object.keys(sc);
    if (keys.length) {
      m.push("", "Parameter scores");
      keys.forEach((k) => {
        const v = sc[k] || {};
        const rate = Math.round(v.max ? (Number(v.s) / Number(v.max)) * 100 : (Number(v.s) || 0) * 10);
        m.push(k + "  " + rate + "%");
        const rm = lvl >= 2 ? "" : one(remarkOf(k), lvl === 0 ? 110 : 60);
        if (rm) m.push(rm);
      });
    }
    const strong = lvl >= 5 ? [] : strongAll.slice(0, lvl >= 4 ? 2 : 4);
    if (strong.length) { m.push("", "Strong points"); strong.forEach((x) => m.push("- " + (lvl >= 3 ? one(x, 90) : x))); }
    const areas = lvl >= 5 ? areasAll.slice(0, 1).map((x) => one(x, 70)) : lvl >= 4 ? areasAll.slice(0, 2).map((x) => one(x, 90)) : lvl >= 3 ? areasAll.slice(0, 3).map((x) => one(x, 110)) : areasAll.slice(0, 5);
    if (areas.length) { m.push("", "Areas of improvement"); areas.forEach((x) => m.push("- " + x)); }
    return [...head, ...m, ...tail].join("\r\n");
  };
  const base = kind === "outlook" ? "mailto:" + to + "?subject=" + encodeURIComponent(subject)
    : "https://mail.google.com/mail/?view=cm&fs=1&tf=1&to=" + encodeURIComponent(to) + "&su=" + encodeURIComponent(subject);
  const build = (t) => base + "&body=" + enc(t);
  const max = kind === "outlook" ? MAX_OUTLOOK : MAX_URL; // classic Outlook drops longer links
  let lvl = 0, text = body(0), url = build(text);
  while (url.length > max && lvl < 5) { lvl++; text = body(lvl); url = build(text); }
  return { to, url, text, base, subject };
}

const esc = (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Same mail as a styled table (pasted into Gmail or Outlook with Ctrl+V). Inline styles only, so mail apps keep them.
export function auditHtml(r, info, who, link, extra) {
  who = who || "agent";
  const day = r.ts ? new Date(r.ts).toLocaleDateString("en-CA") : String(r.date || "").split(",")[0];
  const first = String(r.rep || "").trim().split(/\s+/)[0] || "";
  const score = Math.round(Number(r.total) || 0);
  const tl = r.tl || (info && info.tl) || "";
  const centre = r.center || (info && info.center) || "";
  const B = "border:1px solid #c9ced8;", P = "padding:7px 10px;", F = "font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#1d2433;";
  const p = (t, st) => `<p style="${F}margin:0 0 10px;${st || ""}">${t}</p>`;
  const h = (t) => `<p style="${F}margin:16px 0 6px;font-size:15px;font-weight:700;">${esc(t)}</p>`;
  const facts = [["Centre", centre], ["Officer", r.rep], ["Team leader", tl], ["Call date", day], ["Investor", r.customer], ["Call type", r.type], ["Status of call", r.cstatus || r.outcome]].filter((x) => x[1]);
  let o = p(esc(who === "agent" ? `Hi ${first},` : "Hi,"));
  if (who !== "agent") o += p(esc(`Here is the call audit of ${r.rep || "the agent"} for review.`));
  if (extra && extra.focus) {
    o += p("Please train " + esc(r.rep || "the agent") + " on these focus parameters:", "margin-bottom:4px;");
    o += `<ul style="${F}margin:0 0 10px;">${extra.focus.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>`;
    if (extra.note && extra.note.trim()) o += p("<b>Note:</b> " + esc(extra.note.trim().replace(/\s+/g, " ")));
  }
  o += `<table style="border-collapse:collapse;${F}margin:6px 0 12px;">${facts.map((x) => `<tr><td style="${B}${P}background:#f1f3f8;font-weight:600;">${esc(x[0])}</td><td style="${B}${P}">${esc(x[1])}</td></tr>`).join("")}</table>`;
  const col = score >= 70 ? "#1a8f4c" : score >= 50 ? "#c47a00" : "#c0392b";
  o += `<p style="${F}margin:0;font-size:30px;font-weight:800;color:${col};">${score}%</p>` + p("Total score", "margin:0;color:#5b6475;") + p(`<b>${score} / 100</b> Score`);
  if (r.summary) o += h("Call summary") + p(esc(String(r.summary).replace(/\s+/g, " ").trim()));
  const sc = r.sc || {};
  const keys = Object.keys(sc);
  if (keys.length) {
    const mist = (r.mistakes || []).filter((m) => m && (m.mistake || m.fix));
    const remarkOf = (k) => { const m = mist.find((x) => String(x.parameter || "").trim().toLowerCase() === k.trim().toLowerCase()); return m ? String(m.fix || m.mistake) : ""; };
    o += h("Parameter scores") + `<table style="border-collapse:collapse;width:100%;max-width:640px;${F}">`;
    keys.forEach((k) => {
      const v = sc[k] || {};
      const val = v.max ? (Number(v.s) / Number(v.max)) * 10 : Number(v.s) || 0;
      const c = val >= 7 ? "#1a8f4c" : val >= 5 ? "#c47a00" : "#c0392b";
      const rm = remarkOf(k);
      o += `<tr><td style="${B}${P}background:#f1f3f8;font-weight:600;">${esc(k)}</td><td style="${B}${P}background:#f1f3f8;text-align:right;white-space:nowrap;font-weight:700;color:${c};">${Math.round(val * 10)}%</td></tr>`;
      if (rm) o += `<tr><td colspan="2" style="${B}${P}">${esc(one(rm))}</td></tr>`;
    });
    o += "</table>";
  }
  const strong = (r.strengths || []).filter(Boolean).slice(0, 4);
  if (strong.length) o += h("Strong points") + `<ul style="${F}margin:0 0 10px;">${strong.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  const areas = (r.mistakes || []).filter((m) => m && (m.mistake || m.fix)).slice(0, 5).map((m) => (m.parameter ? m.parameter + ": " : "") + (m.fix || m.mistake));
  if (areas.length) o += h("Areas of improvement") + `<ul style="${F}margin:0 0 10px;">${areas.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  const lk = typeof link === "string" ? { agent: who === "agent" ? link : "", trainer: who !== "agent" ? link : "", tl: "" } : link || {};
  const a = (u) => `<a href="${esc(u)}">${esc(u)}</a>`;
  if (who === "agent") { if (lk.agent) o += p("Please give your feedback here (1 minute):<br>" + a(lk.agent), "margin-top:14px;"); }
  else {
    if (lk.trainer) o += p("<b>Link 1</b> - for the Trainer (confirm the training is done):<br>" + a(lk.trainer));
    if (lk.tl) o += p("<b>Link 2</b> - for the TL (confirm the training is done):<br>" + a(lk.tl));
    if (lk.agent) o += p("<b>Link 3</b> - for the Agent (feedback on the training):<br>" + a(lk.agent));
  }
  o += p("Regards,<br>" + esc(r.auditor || ""), "margin-top:14px;");
  return `<div style="${F}">${o}</div>`;
}

// .eml file with X-Unsent: 1. Classic Outlook opens it as an editable draft (To, Subject and the HTML table filled). One double-click.
const b64 = (t) => { const bytes = new TextEncoder().encode(t); let bin = ""; bytes.forEach((b) => { bin += String.fromCharCode(b); }); return btoa(bin).replace(/.{76}/g, "$&\r\n"); };
export function buildEml(to, subject, text, html) {
  const bd = "=_ca_" + Math.random().toString(36).slice(2);
  const sub = /^[\x20-\x7e]*$/.test(subject) ? subject : "=?UTF-8?B?" + b64(subject).replace(/\r\n/g, "") + "?=";
  return ["X-Unsent: 1", "To: " + to, "Subject: " + sub, "MIME-Version: 1.0", 'Content-Type: multipart/alternative; boundary="' + bd + '"', "",
    "--" + bd, 'Content-Type: text/plain; charset="utf-8"', "Content-Transfer-Encoding: base64", "", b64(text.replace(/\r?\n/g, "\r\n")), "",
    "--" + bd, 'Content-Type: text/html; charset="utf-8"', "Content-Transfer-Encoding: base64", "", b64("<html><body>" + html + "</body></html>"), "",
    "--" + bd + "--", ""].join("\r\n");
}
const downloadEml = (name, eml) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([eml], { type: "message/rfc822" }));
  a.download = name.replace(/[^\w .-]+/g, "_") + ".eml";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
};

const goOutlook = (url) => { window.location.href = url; };
const goGmail = (win, url) => { if (win && !win.closed) win.location.href = url; else window.open(url, "_blank") || (window.location.href = url); };

const toast = (msg) => {
  const d = document.createElement("div");
  d.textContent = msg;
  d.style.cssText = "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:100000;background:#1d2433;color:#fff;padding:12px 18px;border-radius:10px;font:14px Segoe UI,Arial,sans-serif;max-width:560px;box-shadow:0 8px 30px rgba(0,0,0,.35)";
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 14000);
};

// small popup: Outlook or Gmail. The chosen button's click starts the mail (so the browser allows the new tab and the clipboard).
function chooseApp(onPick) {
  const wrap = document.createElement("div");
  wrap.style.cssText = "position:fixed;inset:0;z-index:100001;background:rgba(10,14,25,.55);display:flex;align-items:center;justify-content:center";
  const box = document.createElement("div");
  box.style.cssText = "background:#fff;color:#1d2433;border-radius:14px;padding:20px 22px;font:14px Segoe UI,Arial,sans-serif;max-width:460px;box-shadow:0 20px 60px rgba(0,0,0,.4)";
  box.innerHTML = '<div style="font-weight:700;font-size:16px;margin-bottom:6px">Open this mail in</div><div style="color:#5b6475;margin-bottom:14px">Outlook (table) downloads a draft file: open it and the formatted mail appears in Outlook. Outlook (text) opens plain text. Gmail opens a new tab; the table is copied, press Ctrl+V.</div>';
  const btn = (label, bg, app) => { const b = document.createElement("button"); b.textContent = label; b.style.cssText = "border:0;border-radius:9px;padding:10px 14px;margin:0 8px 8px 0;font-weight:700;cursor:pointer;color:#fff;background:" + bg; b.onclick = () => { wrap.remove(); onPick(app); }; return b; };
  const cancel = document.createElement("button");
  cancel.textContent = "Cancel";
  cancel.style.cssText = "border:1px solid #c9ced8;background:#fff;color:#1d2433;border-radius:9px;padding:10px 14px;cursor:pointer";
  cancel.onclick = () => wrap.remove();
  const row = document.createElement("div");
  row.append(btn("Outlook (table)", "#0f6cbd", "eml"), btn("Outlook (text)", "#5b7fa6", "outlook"), btn("Gmail", "#d93025", "gmail"), cancel);
  box.appendChild(row);
  wrap.appendChild(box);
  wrap.onclick = (e) => { if (e.target === wrap) wrap.remove(); };
  document.body.appendChild(wrap);
}

const copyRich = (htmlP, textP) => {
  try {
    if (!navigator.clipboard || !window.ClipboardItem) return Promise.resolve(false);
    return navigator.clipboard.write([new ClipboardItem({ "text/html": htmlP.then((h) => new Blob([h], { type: "text/html" })), "text/plain": textP.then((t) => new Blob([t], { type: "text/plain" })) })]).then(() => true).catch(() => false);
  } catch { return Promise.resolve(false); }
};

const makeLinks = async (r) => {
  let link = {};
  try {
    const res = await api("/api/feedback", { method: "POST", body: JSON.stringify({ action: "link", ts: r.ts }) });
    const j = await res.json();
    if (res.ok && j.id) link = { agent: window.location.origin + "/feedback.html?id=" + j.id + "&as=agent", trainer: window.location.origin + "/feedback.html?id=" + j.id + "&as=trainer", tl: window.location.origin + "/feedback.html?id=" + j.id + "&as=tl" };
  } catch {}
  return link;
};

// shared by all mail buttons: pick Outlook or Gmail, create the feedback link, then open the mail
function run(r, info, who, extra) {
  chooseApp((app) => {
    const win = app === "gmail" ? window.open("", "_blank") : null; // opened on the click so the browser does not block it
    const bundle = makeLinks(r).then((link) => ({ html: auditHtml(r, info, who, link, extra), outlook: auditMailto(r, info, who, link, extra, "outlook"), gmail: auditMailto(r, info, who, link, extra, "gmail") }));
    const copied = copyRich(bundle.then((b) => b.html), bundle.then((b) => b.gmail.text));
    bundle.then(async (b) => {
      const ok = app === "eml" ? false : await Promise.race([copied, new Promise((res) => setTimeout(() => res(false), 2500))]); // never hang on the clipboard
      if (app === "eml") {
        const to = emailFor(info, who) || (extra && extra.to) || "";
        downloadEml("Call Audit - " + (r.rep || "Agent"), buildEml(to, b.gmail.subject, b.gmail.text, b.html));
        toast("Draft file downloaded. Open it (double-click in the downloads bar): the formatted mail opens in Outlook, then press Send.");
      } else if (app === "gmail") {
        goGmail(win, ok ? b.gmail.base : b.gmail.url);
        toast(ok ? "Gmail opened. The mail table is copied: click the message area and press Ctrl+V." : "Gmail opened with the text version.");
      } else {
        goOutlook(b.outlook.url);
        if (ok) toast("Outlook opened with the text mail. Want the table instead? Clear the message, press Ctrl+V.");
      }
    });
  });
}

export function openAuditMail(r, info, who) {
  who = who || "agent";
  const to = emailFor(info, who);
  if (!to && !window.confirm("No " + WHO[who] + " email saved for " + (r.rep || "this agent") + ". Add it in Settings > Agents. Open a blank mail anyway?")) return;
  run(r, info, who);
}

// "Send Draft": trainer mail with the chosen focus parameters and a note. The user presses Send in their mail app.
export function openDraftMail(r, to, focus, note) {
  run(r, { trainerEmail: to }, "trainer", { to, focus, note });
}
