import { configured, pipeline, roleOf, parse, newId } from "../../../lib/db";

export const dynamic = "force-dynamic";

const clip = (s, n) => String(s == null ? "" : s).slice(0, n).trim();
const YN = ["yes", "no", "partly"];

// feedback of one audit: { id, ts, rep, created, agent: {...}, trainer: {...} }
// "Complete" = the agent AND the trainer have both answered. Stored in new keys only: "fb" (id -> record) and "fbts" (audit ts -> id).
const statusOf = (f) => (f && f.agent && f.trainer ? "Complete" : "Pending");
// The agent's and the trainer's answers are saved in their own fields ("fbr": "<id>:agent" / "<id>:trainer"),
// so two people sending at the same moment can never overwrite each other.
const withAnswers = (f, ag, tr, tl) => ({ ...f, agent: parse(ag), trainer: parse(tr), tl: parse(tl) });

// GET ?id=  -> public (the agent / trainer opens it from the mail link; the id is unguessable): only what the form needs
// GET       -> admin only: every feedback record with its audit
export async function GET(req) {
  if (!configured()) return Response.json({ items: [], error: "Database not connected" });
  const id = new URL(req.url).searchParams.get("id");
  try {
    if (id) {
      const [v, ag, tr, tl] = await pipeline([["HGET", "fb", id], ["HGET", "fbr", id + ":agent"], ["HGET", "fbr", id + ":trainer"], ["HGET", "fbr", id + ":tl"]]);
      const f = withAnswers(parse(v) || {}, ag, tr, tl);
      if (!f.id) return Response.json({ error: "This link is not valid." }, { status: 404 });
      const [av] = await pipeline([["HGET", "audits", String(f.ts)]]);
      const a = parse(av) || {};
      return Response.json({ fb: { rep: f.rep, date: String(a.date || "").split(",")[0], customer: a.customer || "", score: a.total, agentDone: Boolean(f.agent), trainerDone: Boolean(f.trainer), tlDone: Boolean(f.tl) } });
    }
    if (await roleOf(req) !== "admin") return Response.json({ error: "locked" }, { status: 401 });
    const [flat, rflat] = await pipeline([["HGETALL", "fb"], ["HGETALL", "fbr"]]);
    const ans = {};
    for (let i = 0; i < (rflat || []).length; i += 2) ans[rflat[i]] = rflat[i + 1];
    const recs = [];
    for (let i = 1; i < (flat || []).length; i += 2) { const f = parse(flat[i]); if (f) recs.push(withAnswers(f, ans[f.id + ":agent"], ans[f.id + ":trainer"], ans[f.id + ":tl"])); }
    const au = recs.length ? await pipeline(recs.map((f) => ["HGET", "audits", String(f.ts)])) : [];
    const items = recs.map((f, i) => {
      const a = parse(au[i]) || {};
      return { id: f.id, ts: f.ts, rep: f.rep, created: f.created, agent: f.agent || null, trainer: f.trainer || null, tl: f.tl || null, status: statusOf(f), date: String(a.date || "").split(",")[0], customer: a.customer || "", score: a.total, auditor: a.auditor || "" };
    }).sort((x, y) => (y.ts || 0) - (x.ts || 0));
    return Response.json({ items });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(req) {
  if (!configured()) return Response.json({ error: "Database not connected" }, { status: 501 });
  try {
    const b = await req.json();
    // admin: get or create the feedback link of an audit
    if (b.action === "link") {
      if (await roleOf(req) !== "admin") return Response.json({ error: "locked" }, { status: 401 });
      const ts = String(b.ts || "");
      const [av, cur] = await pipeline([["HGET", "audits", ts], ["HGET", "fbts", ts]]);
      const a = parse(av);
      if (!a) return Response.json({ error: "Audit not found" }, { status: 404 });
      if (cur) return Response.json({ id: cur });
      // HSETNX: if two clicks come at the same moment, only the first link is kept
      const id = newId();
      await pipeline([["HSETNX", "fbts", ts, id]]);
      const [win] = await pipeline([["HGET", "fbts", ts]]);
      if (win === id) await pipeline([["HSET", "fb", id, JSON.stringify({ id, ts: a.ts, rep: a.rep, created: Date.now() })]]);
      return Response.json({ id: win });
    }
    // public: the agent or the trainer sends the form
    const id = clip(b.id, 60);
    const [v] = await pipeline([["HGET", "fb", id]]);
    const f = parse(v);
    if (!f) return Response.json({ error: "This link is not valid." }, { status: 404 });
    let field = "", rec = null;
    if (b.as === "agent") {
      const trainerOk = clip(b.trainerOk, 10);
      if (!YN.includes(trainerOk)) return Response.json({ error: "Please say whether the trainer gave you proper training." }, { status: 400 });
      field = id + ":agent"; rec = { at: Date.now(), trainerOk, tlIssue: clip(b.tlIssue, 2000), text: clip(b.text, 2000) };
    } else if (b.as === "trainer" || b.as === "tl") {
      const done = clip(b.done, 10);
      if (!YN.includes(done)) return Response.json({ error: "Please say whether the training was given." }, { status: 400 });
      const name = clip(b.name, 120);
      if (!name) return Response.json({ error: "Please enter your name." }, { status: 400 });
      field = id + ":" + b.as; rec = { at: Date.now(), done, name, date: clip(b.date, 20), remarks: clip(b.remarks, 2000) };
    } else return Response.json({ error: "Bad request" }, { status: 400 });
    await pipeline([["HSET", "fbr", field, JSON.stringify(rec)]]);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}
