"use client";
import { useEffect, useState } from "react";
import { useStore, api, colr, avg, uniq, fmtDur } from "../components/data";
import { continueAudit } from "../../lib/continue";
import { Gate, AdminNav, Modal, Detail } from "../components/ui";
import { FilterBar, useFilters } from "../components/filters";
import { infoOf, custKey } from "../../lib/filters";
import { weakParams, notScored, bodN } from "../../lib/defaults";

const dayOf = (ts) => new Date(ts).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const timeOf = (ts) => new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export default function CallsPage() {
  const S = useStore("full");
  const F = useFilters(S);
  const { params, amap, mcfg, tasks } = S;
  const hist = S.audits, list = F.V.list, scoredList = list.filter((h) => !notScored(h));
  const [view, setView] = useState("agents"), [open, setOpen] = useState(null), [agOpen, setAgOpen] = useState(null), [fromAg, setFromAg] = useState(null), [busy, setBusy] = useState(false), [more, setMore] = useState(60);

  useEffect(() => {
    if (!S.configured || S.locked) return;
    const t = setInterval(() => { if (!busy) S.refresh(); }, 45000);
    return () => clearInterval(t);
  }, [S.configured, S.locked, busy]);

  const info = (h) => infoOf(amap, h);
  const taskMap = Object.fromEntries(tasks.map((t) => [t.id, t]));
  const passMark = mcfg.passPct == null ? 70 : mcfg.passPct;
  const tone = (h) => (notScored(h) ? "ns" : h.total >= passMark ? "ok" : h.total >= (mcfg.weakPct || 60) ? "mid" : "low");
  const ini = (n) => String(n || "?").trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
  const weakOf = (h) => weakParams(h, params, mcfg.weakPct);

  // one group per customer: the calls of the same customer sit in one card
  const groups = (() => {
    const m = new Map();
    list.forEach((h) => { const k = custKey(h); if (!m.has(k)) m.set(k, []); m.get(k).push(h); });
    return [...m.entries()].map(([key, calls]) => { calls.sort((a, b) => a.ts - b.ts); const latest = calls[calls.length - 1]; return { key, calls, latest, reps: uniq(calls.map((c) => c.rep)) }; }).sort((a, b) => b.latest.ts - a.latest.ts);
  })();

  const sendMail = async (r, mode) => {
    setBusy(true);
    try {
      const res = await api("/api/notify", { method: "POST", body: JSON.stringify({ audit: r, mode }) });
      const j = await res.json();
      const u = res.ok ? { ...r, mail: j.mail, tasks: j.tasks } : { ...r, mail: { ...(r.mail || {}), err: j.error || "Email failed" } };
      S.setAudits(hist.map((x) => (x.ts === r.ts ? u : x))); S.loadTasks();
    } catch (e) { S.setAudits(hist.map((x) => (x.ts === r.ts ? { ...r, mail: { ...(r.mail || {}), err: e.message } } : x))); }
    setBusy(false);
  };

  const delAudits = async (tss, question) => {
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      const res = await api("/api/store", { method: "POST", body: JSON.stringify({ action: "delete", tss }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not delete");
      const gone = new Set(tss.map(Number));
      const rest = open ? (groups.find((g) => g.key === open.key) || { calls: [] }).calls.filter((c) => !gone.has(c.ts)) : [];
      S.setAudits(hist.filter((h) => !gone.has(h.ts))); S.loadTasks();
      setOpen(open && rest.length ? { key: open.key, ts: rest[rest.length - 1].ts } : null);
    } catch (e) { window.alert(e.message); }
    setBusy(false);
  };
  const askOne = (h) => delAudits([h.ts], `Delete this audit${h.customer ? " of " + h.customer : ""}? Its script, recording and follow-ups are removed too. This cannot be undone.`);
  const askGroup = (g) => delAudits(g.calls.map((c) => c.ts), `Delete all ${g.calls.length} audits of ${g.latest.customer || "this customer"}? Their scripts, recordings and follow-ups are removed too. This cannot be undone.`);

  // a card for one call
  const callCard = (h, g) => {
    const mine = hist.filter((x) => x.rep === h.rep).sort((x, y) => (x.ts || 0) - (y.ts || 0));
    const n = mine.findIndex((x) => x.ts === h.ts) + 1, i = info(h), nm = (h.mistakes || []).length, wk = weakOf(h).length, bd = bodN(h), t = tone(h);
    return (
      <div key={h.ts} className={"cd nx " + t} onClick={() => setOpen({ key: g ? g.key : custKey(h), ts: h.ts })}>
        <div className="nx-top">
          <span className="nx-av">{ini(h.rep)}</span>
          <div className="nx-who"><b>{h.rep}</b><small>{h.customer || "Customer not named"}{h.contactId ? " · ID " + h.contactId : ""}</small><em className="nx-role">{i.center} · TL {i.tl || "-"}</em></div>
          <div className="nx-sc"><b>{t === "ns" ? "N/S" : h.total + "%"}</b><i>{t === "ns" ? "Not scored" : t === "ok" ? "Pass" : "Fail"}</i></div>
        </div>
        <div className="nx-box">
          <div className="r"><b>{nm}</b><span>Mistakes</span></div>
          <div className="a"><b>{wk}</b><span>Weak</span></div>
          <div className={"p" + (bd ? " on" : "")} title="Benefit of doubt: parameters the agent had no fair chance on, not scored"><b>{bd}</b><span>BOD</span></div>
        </div>
        <div className="nx-pr"><span>Score</span><b>{t === "ns" ? "not scored" : h.total + "% (pass " + passMark + "%)"}</b></div>
        {t !== "ns" ? <div className="nx-bar"><s style={{ width: Math.min(100, Math.max(0, h.total)) + "%" }} /><u style={{ left: passMark + "%" }} /></div> : <div className="nx-bar"><s style={{ width: 0 }} /></div>}
        <div className="nx-chips">
          <span className="k">Audit {n}/{mine.length}</span>
          <span className="k dur" title="Call length">⏱ {h.durationSec ? fmtDur(h.durationSec) + " min" : "length n/a"}</span>
          {h.type ? <span className="k">{h.type}</span> : null}
          {h.src ? <span className="k">{h.src}</span> : null}
          {h.outcome ? <span className={"k " + (h.outcome === "Likely Sale" ? "g" : h.outcome === "Lost" ? "r" : "a")}>{h.outcome}</span> : null}
          {h.incomplete && <span className="k r" title={h.incompleteReason || ""}>Call cut</span>}
          {h.followup && <span className="k p">Follow-up #{h.followup.n}</span>}
          {h.clips && h.clips.length > 1 && <span className="k p">{h.clips.length} calls</span>}
          {h.cmp && h.cmp.delta != null && h.cmp.delta !== 0 && <span className={"k " + (h.cmp.delta > 0 ? "g" : "r")}>{h.cmp.delta > 0 ? "▲" : "▼"} {Math.abs(h.cmp.delta)} pts</span>}
        </div>
        <div className="nx-ft"><span>{dayOf(h.ts)}, {timeOf(h.ts)}</span><span className="nx-open">Open ›</span><button className="cdx" disabled={busy} onClick={(e) => { e.stopPropagation(); askOne(h); }} aria-label="Delete this audit" title="Delete this audit">🗑</button></div>
      </div>);
  };
  // a card for a customer with 2 or more audited calls
  const groupCard = (g) => {
    const L = g.latest, nm = g.calls.reduce((x, c) => x + (c.mistakes || []).length, 0), bd = g.calls.reduce((x, c) => x + bodN(c), 0), t = tone(L);
    const sc = g.calls.filter((c) => !notScored(c)), av = sc.length ? Math.round(avg(sc.map((c) => c.total))) : null;
    return (
      <div key={g.key} className={"cd nx grp " + t} onClick={() => setOpen({ key: g.key, ts: L.ts })}>
        <div className="nx-top">
          <div className="nx-who"><b>{L.customer || "Customer not named"}</b><small>{L.contactId ? "ID " + L.contactId : "No contact ID"}</small></div>
          <div className="nx-sc" title="Latest call"><b>{t === "ns" ? "N/S" : L.total + "%"}</b><i>Latest{av != null ? " · avg " + av + "%" : ""}</i></div>
        </div>
        <div className="nx-ag"><span className="nx-av">{ini(g.reps[0])}</span><div><b>{g.reps.join(", ")}</b><small>{info(L).center}</small></div><span className="nx-out p">{g.calls.length} audits</span></div>
        <div className="nx-strip" aria-label="Score of each call, oldest first">{g.calls.map((c, i) => <i key={c.ts} className={tone(c)} title={notScored(c) ? `Call ${i + 1}: not scored (BOD) on ${dayOf(c.ts)}` : `Call ${i + 1}: ${c.total}% on ${dayOf(c.ts)}`}>{notScored(c) ? "BOD" : c.total}</i>)}</div>
        <div className="nx-chips">
          <span className={"k " + (nm ? "r" : "g")}>{nm} mistake{nm === 1 ? "" : "s"}</span>
          <span className={"k bod" + (bd ? " on" : "")} title="Benefit of doubt parameters across these audits">BOD {bd}</span>
          {g.calls.some((c) => c.durationSec) ? <span className="k">{fmtDur(g.calls.reduce((x, c) => x + (c.durationSec || 0), 0))} min total</span> : null}
        </div>
        <div className="nx-ft"><span>{dayOf(g.calls[0].ts)} to {dayOf(L.ts)}</span><span className="nx-open">Open ›</span><button className="cdx" disabled={busy} onClick={(e) => { e.stopPropagation(); askGroup(g); }} aria-label={`Delete all ${g.calls.length} audits`} title="Delete all audits of this customer">🗑 all</button></div>
      </div>);
  };

  // one card per agent
  const agents = uniq(list.map((h) => h.rep)).map((name) => {
    const all = list.filter((h) => h.rep === name).sort((a, b) => b.ts - a.ts), au0 = scoredList.filter((h) => h.rep === name).sort((a, b) => b.ts - a.ts), au = au0.length ? au0 : all, i = info(au[0]), wk = {};
    au.forEach((h) => weakOf(h).forEach((w) => { wk[w.label] = (wk[w.label] || 0) + 1; }));
    return { name, center: i.center, tl: i.tl, n: all.length, avg: au0.length ? Math.round(avg(au0.map((h) => h.total))) : null, last: au0.length ? au0[0].total : null, calls: all, nm: all.reduce((x, h) => x + (h.mistakes || []).length, 0), wkN: all.reduce((x, h) => x + weakOf(h).length, 0), dur: all.reduce((x, h) => x + (h.durationSec || 0), 0), bod: hist.filter((h) => h.rep === name).reduce((x, h) => x + bodN(h), 0), delta: au0[1] ? au0[0].total - au0[1].total : null, top: Object.entries(wk).sort((a, b) => b[1] - a[1]).slice(0, 3), lastTs: au[0].ts };
  }).sort((a, b) => b.lastTs - a.lastTs);

  // ?ts=<audit> in the address opens that call (used by the dashboard)
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("ts");
    if (!t || !hist.length || window.__tsDone) return;
    const c = hist.find((x) => String(x.ts) === t);
    if (c) { window.__tsDone = true; setOpen({ key: custKey(c), ts: c.ts }); }
  }, [hist.length, list.length]);
  const og = open ? groups.find((g) => g.key === open.key) : null;
  const sel = og ? og.calls.find((c) => c.ts === open.ts) || og.latest : null;

  return (
    <Gate S={S} title="Audited calls">
      <AdminNav active="/calls" S={S} sub="Audited calls" />
      <div className="main">
        <FilterBar F={F} title="Audited Calls" sub="Every audit, with the customer and the mistakes" />
        <div className="row noprint" style={{ marginBottom: 14 }}>
          <div className="seg">
            <button className={view === "cust" ? "on" : ""} onClick={() => setView("cust")}>By customer ({groups.length})</button>
            <button className={view === "calls" ? "on" : ""} onClick={() => setView("calls")}>By call ({list.length})</button>
            <button className={view === "agents" ? "on" : ""} onClick={() => setView("agents")}>By agent ({agents.length})</button>
          </div>
          <span className="muted" style={{ fontSize: 13 }}>{view === "cust" ? "The calls of one customer are in one card. Open a card to choose a call." : view === "calls" ? "One card for every call." : "One card per agent. Open a card to see all his audited calls."}</span>
        </div>

        {view === "agents" && (
          <div>
            {!agents.length && <div className="empty">No audits match these filters.</div>}
            <div className="cg">
              {agents.map((a) => { const tv = a.avg == null ? "ns" : a.avg >= passMark ? "ok" : a.avg >= (mcfg.weakPct || 60) ? "mid" : "low"; return (
                <div key={a.name} className={"cd nx " + tv} onClick={() => setAgOpen(a.name)}>
                  <div className="nx-top">
                    <span className="nx-av">{ini(a.name)}</span>
                    <div className="nx-who"><b>{a.name}</b><small>{a.n} call{a.n === 1 ? "" : "s"} audited</small><em className="nx-role">{a.center} · TL {a.tl || "-"}</em></div>
                    <div className="nx-sc" title="Average of the scored calls"><b>{a.avg == null ? "N/S" : a.avg + "%"}</b><i>{a.avg == null ? "Not scored" : "Average"}</i></div>
                  </div>
                  <div className="nx-box">
                    <div className="r"><b>{a.nm}</b><span>Mistakes</span></div>
                    <div className="a"><b>{a.wkN}</b><span>Weak</span></div>
                    <div className={"p" + (a.bod ? " on" : "")} title="Benefit of doubt: parameters the agent had no fair chance on, not scored"><b>{a.bod}</b><span>BOD</span></div>
                  </div>
                  <div className="nx-pr"><span>Average score</span><b>{a.avg == null ? "not scored" : a.avg + "% (pass " + passMark + "%)"}</b></div>
                  <div className="nx-bar"><s style={{ width: (a.avg == null ? 0 : Math.min(100, Math.max(0, a.avg))) + "%" }} /><u style={{ left: passMark + "%" }} /></div>
                  <div className="nx-chips">
                    <span className="k">{a.n} audit{a.n === 1 ? "" : "s"}</span>
                    {a.dur ? <span className="k dur">⏱ {fmtDur(a.dur)} min total</span> : null}
                    {a.delta != null && <span className={"k " + (a.delta > 0 ? "g" : a.delta < 0 ? "r" : "")}>{a.delta > 0 ? "▲" : a.delta < 0 ? "▼" : "–"} {Math.abs(a.delta)} pts</span>}
                  </div>
                  <div className="nx-ft"><span>Last: {dayOf(a.lastTs)}</span><span className="nx-open">Open ›</span></div>
                </div>); })}
            </div>
          </div>
        )}

        {view !== "agents" && (
          <div>
            {!list.length && <div className="empty">No audits match these filters yet.</div>}
            <div className="cg">
              {view === "cust" ? groups.slice(0, more).map((g) => (g.calls.length > 1 ? groupCard(g) : callCard(g.latest, g))) : list.slice(0, more).map((h) => callCard(h))}
            </div>
            {(view === "cust" ? groups.length : list.length) > more && <div className="row" style={{ marginTop: 12, justifyContent: "center" }}><button className="g" onClick={() => setMore(more + 60)}>Show more ({(view === "cust" ? groups.length : list.length) - more} left)</button></div>}
          </div>
        )}
      </div>
      {agOpen && (() => { const a = agents.find((x) => x.name === agOpen); return a ? (
        <Modal onClose={() => { setAgOpen(null); setFromAg(null); }}>
          <div className="cust-h"><h3>{a.name}</h3><span className="muted">{a.center}, TL {a.tl || "-"}</span><span className="tag own">{a.n} audited call{a.n === 1 ? "" : "s"}</span></div>
          <div className="aglist">
            {a.calls.map((c, k) => (
              <div key={c.ts} className="agc-r" onClick={() => { setAgOpen(null); setFromAg(a.name); setOpen({ key: custKey(c), ts: c.ts }); }} title="Open this call">
                <span className="agc-n">{a.calls.length - k}</span>
                <b className="agc-c">{c.customer || "Customer not named"}{c.contactId ? " · ID " + c.contactId : ""}</b>
                <span className="score agc-s" style={{ background: notScored(c) ? "#8a93a6" : colr(c.total) }}>{notScored(c) ? "N/S" : c.total + "%"}</span>
                <small className="agc-d">{dayOf(c.ts)}, {timeOf(c.ts)}{c.durationSec ? " · ⏱ " + fmtDur(c.durationSec) + " min" : ""}</small>
                <span className="agc-m"><i className="r" title="Mistakes">{(c.mistakes || []).length}</i><i className="a" title="Weak">{weakOf(c).length}</i><i className="p" title="BOD">{bodN(c)}</i><span className="agc-go">›</span></span>
              </div>))}
          </div>
          <small className="muted">Boxes: mistakes / weak / BOD. Tap a call to open it.</small>
        </Modal>) : null; })()}
      {open && og && sel && (
        <Modal onClose={() => { setOpen(null); setFromAg(null); }}>
          {fromAg && <button className="g" style={{ marginBottom: 8 }} onClick={() => { setOpen(null); setAgOpen(fromAg); setFromAg(null); }}>‹ Back to list</button>}
          {og.calls.length > 1 && (
            <div>
              <div className="cust-h"><h3>{sel.customer || "Customer not named"}</h3>{sel.contactId ? <span className="muted">Contact ID {sel.contactId}</span> : null}<span className="tag own">{og.calls.length} audited calls</span></div>
              <div className="cpick" role="tablist" aria-label="Choose a call">
                {og.calls.map((c, i) => (
                  <button key={c.ts} role="tab" aria-selected={c.ts === sel.ts} className={"cpk" + (c.ts === sel.ts ? " on" : "")} onClick={() => setOpen({ key: og.key, ts: c.ts })}>
                    <span className="cpk-n">Call {i + 1}{i === og.calls.length - 1 ? " (latest)" : ""}{c.followup ? " · follow-up" : ""}</span>
                    <b>{dayOf(c.ts)}</b>
                    <span>{timeOf(c.ts)}{c.durationSec ? `, ${fmtDur(c.durationSec)} min` : ""}</span>
                    <span className="cpk-r"><span className="score" style={{ background: notScored(c) ? "#8a93a6" : colr(c.total) }}>{notScored(c) ? "Not scored" : c.total + "%"}</span><small>{c.rep}</small></span>
                  </button>))}
              </div>
            </div>)}
          <Detail key={sel.ts} r={sel} info={info(sel)} params={params} weakPct={mcfg.weakPct} taskMap={taskMap} busy={busy} onSend={(m) => sendMail(sel, m)} onDelete={() => askOne(sel)} onContinue={(file, say) => continueAudit({ r: sel, file, params, mcfg, amap: S.amap, say }).then((u) => { S.setAudits(hist.map((x) => (x.ts === sel.ts ? { ...u, tasks: x.tasks } : x))); })} />
        </Modal>)}
    </Gate>
  );
    }
