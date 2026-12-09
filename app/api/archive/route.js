import { configured, pipeline, roleOf, parse } from "../../../lib/db";
import { signAudio } from "../../../lib/audio";
import { archiveToken, archiveAuth } from "../../../lib/archive";

export const dynamic = "force-dynamic";

const baseTs = (k) => String(k).split("-")[0];

// recordings that are saved in the app but not yet copied to Drive
async function pending() {
  const [flat] = await pipeline([["HGETALL", "audio"]]);
  const [doneFlat] = await pipeline([["HKEYS", "archived"]]);
  const done = new Set(doneFlat || []);
  const out = [];
  for (let i = 0; i + 1 < (flat || []).length; i += 2) if (!done.has(flat[i])) out.push(flat[i]);
  return out;
}

export async function GET(req) {
  if (!configured()) return Response.json({ error: "Database not connected" }, { status: 501 });
  const q = new URL(req.url).searchParams;
  // 1. the Apps Script asks what to copy (needs the archive key)
  if (q.get("key") || req.headers.get("x-archive-key")) {
    if (!archiveAuth(req)) return Response.json({ error: "bad key" }, { status: 401 });
    const keys = (await pending()).sort().slice(0, 10);
    const items = [];
    for (const k of keys) {
      const [au] = await pipeline([["HGET", "audits", baseTs(k)]]);
      const a = parse(au) || {};
      const exp = Date.now() + 3600000;
      items.push({ key: k, ts: Number(baseTs(k)), agent: a.rep || "Unknown", center: a.center || a.centre || "", customer: a.customer || "", score: a.total, date: a.ts || Number(baseTs(k)), url: `/api/audio?ts=${encodeURIComponent(k)}&exp=${exp}&sig=${signAudio(k, exp)}` });
    }
    return Response.json({ items });
  }
  // 2. the admin page. The app always sends the x-pass header; a plain browser visit to this URL cannot,
  // and another site cannot (no CORS). So the list is not readable just by opening the link.
  if (!req.headers.has("x-pass") || roleOf(req) !== "admin") return Response.json({ error: "locked" }, { status: 401 });
  const [flat] = await pipeline([["HGETALL", "archived"]]);
  const archived = [];
  for (let i = 1; i < (flat || []).length; i += 2) { const r = parse(flat[i]); if (r) archived.push({ key: flat[i - 1], ...r }); }
  archived.sort((a, b) => (b.date || 0) - (a.date || 0));
  const [metaRaw] = await pipeline([["GET", "archive_meta"]]);
  const p = await pending();
  return Response.json({ archived, pending: p.length, meta: parse(metaRaw) || {}, key: q.get("setup") ? archiveToken() : undefined });
}

// the Apps Script reports a copied recording
export async function POST(req) {
  if (!configured()) return Response.json({ error: "Database not connected" }, { status: 501 });
  if (!archiveAuth(req)) return Response.json({ error: "bad key" }, { status: 401 });
  try {
    const b = await req.json();
    if (b.action === "done" && b.key && b.fileId) {
      const rec = { fileId: String(b.fileId).slice(0, 120), url: String(b.url || "").slice(0, 300), name: String(b.name || "").slice(0, 200), agent: String(b.agent || "").slice(0, 120), center: String(b.center || "").slice(0, 80), customer: String(b.customer || "").slice(0, 120), score: b.score, date: Number(b.date) || Date.now(), at: Date.now() };
      const cmds = [["HSET", "archived", String(b.key), JSON.stringify(rec)]];
      const [mraw] = await pipeline([["GET", "archive_meta"]]);
      const meta = { ...(parse(mraw) || {}), lastRun: Date.now() };
      if (b.folderUrl) meta.folderUrl = String(b.folderUrl).slice(0, 300);
      cmds.push(["SET", "archive_meta", JSON.stringify(meta)]);
      await pipeline(cmds);
      return Response.json({ ok: true });
    }
    return Response.json({ error: "bad request" }, { status: 400 });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}
