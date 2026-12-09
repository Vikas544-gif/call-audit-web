import { configured, pipeline, roleOf, protectedApp, parse } from "../../../lib/db";
import { cmpOf } from "../../../lib/cmp";
import { del } from "@vercel/blob";
import { createHash } from "crypto";
import { parseEntry, purgeExpired, DAY } from "../../../lib/audio";
import { MCFG, OWNERS_V, DEFAULT_PARAMS, applyOwners, notScored } from "../../../lib/defaults";

export const dynamic = "force-dynamic";

const KEYS = ["params3", "centers", "amap", "mcfg3", "auditors"];

// short-lived per-instance cache: with several people opening pages at once the same data
// is read over and over within seconds; a few seconds of freshness is plenty for a dashboard
const CACHE_TTL = 8000;
const cache = {};
const bust = () => { Object.keys(cache).forEach((k) => { cache[k] = null; }); };

// ETag: when nothing changed since the browser last asked, answer 304 (tiny) instead of resending all audits (~100 KB).
// Same data, same page; only saves transfer. Vary on x-pass because admin and auditor get different bodies.
const sendJson = (req, body) => {
  const text = JSON.stringify(body);
  const etag = '"' + createHash("sha1").update(text).digest("hex") + '"';
  const h = { etag, "cache-control": "private, no-cache", vary: "x-pass" };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: h });
  return new Response(text, { headers: { ...h, "content-type": "application/json" } });
};

async function readCfg() {
  const [vals] = await pipeline([["MGET", ...KEYS]]);
  const o = {};
  KEYS.forEach((k, i) => { o[k] = parse(vals[i]); });
  // one-time: when the owner table (Trainer / TL per parameter) changes, saved settings get the new owners once
  if (!o.mcfg3 || o.mcfg3.ownersV !== OWNERS_V) {
    o.params3 = applyOwners(o.params3 && o.params3.length ? o.params3 : DEFAULT_PARAMS);
    o.mcfg3 = { ...MCFG, ...(o.mcfg3 || {}), ownersV: OWNERS_V };
    await pipeline([["SET", "params3", JSON.stringify(o.params3)], ["SET", "mcfg3", JSON.stringify(o.mcfg3)]]);
  }
  // Scoring calibration is locked at 0: an older non-zero value stored in mcfg3 is cleared here and written back once.
  if (o.mcfg3 && Number(o.mcfg3.calib) !== 0) {
    o.mcfg3 = { ...o.mcfg3, calib: 0 };
    await pipeline([["SET", "mcfg3", JSON.stringify(o.mcfg3)]]);
  }
  return o;
}

export async function GET(req) {
  const role = roleOf(req);
  if (!role) return Response.json({ error: "locked" }, { status: 401 });
  if (!configured()) return Response.json({ configured: false, role });
  const scope = new URL(req.url).searchParams.get("scope");
  const ckey = (scope === "audit" ? "audit" : "full") + "|" + role;
  const hit = cache[ckey];
  if (hit && Date.now() - hit.t < CACHE_TTL) return sendJson(req, hit.body);
  try {
    if (scope === "audit") {
      const o = await readCfg();
      const amap = (o.amap || []).map(({ email, tlEmail, trainerEmail, ...rest }) => rest);
      const c = o.mcfg3 || {};
      const mcfg3 = { auto: c.auto, weakPct: c.weakPct, calib: 0, objs: c.objs, delayOn: c.delayOn, delaySec: c.delaySec, delayPct: c.delayPct, delayParam: c.delayParam };
      const body = { configured: true, role, params3: o.params3, centers: o.centers, amap, mcfg3, auditors: o.auditors || [] };
      cache[ckey] = { t: Date.now(), body };
      return sendJson(req, body);
    }
    if (role !== "admin") return Response.json({ error: "admin only" }, { status: 403 });
    // audits and config are fetched at the same time (one wait instead of two)
    const [[flat], o] = await Promise.all([pipeline([["HGETALL", "audits"]]), readCfg()]);
    const audits = [];
    for (let i = 1; i < (flat || []).length; i += 2) { const a = parse(flat[i]); if (a) audits.push(a); }
    audits.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    const body = { configured: true, role, protected: protectedApp(), audits, ...o };
    cache[ckey] = { t: Date.now(), body };
    return sendJson(req, body);
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(req) {
  const role = roleOf(req);
  if (!role) return Response.json({ error: "locked" }, { status: 401 });
  if (!configured()) return Response.json({ configured: false });
  try {
    const b = await req.json();
    if (b.action === "set" && KEYS.includes(b.key)) {
      if (role !== "admin") return Response.json({ error: "admin only" }, { status: 403 });
      // scoring calibration is locked at 0: even a direct API call cannot store a different value
      const value = b.key === "mcfg3" && b.value && typeof b.value === "object" ? { ...b.value, calib: 0 } : b.value;
      await pipeline([["SET", b.key, JSON.stringify(value)]]);
      bust();
      return Response.json({ ok: true });
    }
    if (b.action === "audit" && b.audit && b.audit.ts && b.audit.rep) {
      const a = b.audit;
      const key = String(a.rep).trim().toLowerCase();
      // "vs last call" is worked out here (the audit page never reads other audits). A small per-agent index keeps it fast.
      const [lastRaw] = await pipeline([["HGET", "last", key]]);
      let prev = parse(lastRaw);
      if (!prev || prev.ts >= a.ts) {
        prev = null;
        const [flat] = await pipeline([["HGETALL", "audits"]]);
        for (let i = 1; i < (flat || []).length; i += 2) {
          const x = parse(flat[i]);
          if (x && String(x.rep).trim().toLowerCase() === key && x.ts < a.ts && !notScored(x) && (!prev || x.ts > prev.ts)) prev = x;
        }
      }
      a.cmp = cmpOf(a, prev);
      const cmds = [];
      // the call recording (kept for keepDays) is attached to this audit, so the call can be played any time later
      if (b.audioId) {
        const [tx] = await pipeline([["HGET", "tx", String(b.audioId)]]);
        const e = parseEntry(tx);
        if (e) {
          const [mc] = await pipeline([["GET", "mcfg3"]]);
          const kd = (parse(mc) || {}).keepDays;
          const days = kd == null ? 90 : Number(kd) || 0;
          if (days > 0) {
            const exp = Date.now() + days * DAY;
            a.hasAudio = true; a.audioExp = exp;
            cmds.push(["HSET", "audio", String(a.ts), JSON.stringify({ url: e.url, t: Date.now(), exp })], ["ZADD", "audio_exp", String(exp), String(a.ts)]);
          } else { try { await del(e.url); } catch {} }
          cmds.push(["HDEL", "tx", String(b.audioId)], ["ZREM", "tx_exp", String(b.audioId)]);
        }
      }
      // several recordings of the same customer, kept as clips of ONE combined audit (call 1..N stay playable)
      if (Array.isArray(b.audioIds) && b.audioIds.length) {
        const [mc] = await pipeline([["GET", "mcfg3"]]);
        const kd = (parse(mc) || {}).keepDays;
        const days = kd == null ? 90 : Number(kd) || 0;
        const clips = Array.isArray(a.clips) ? a.clips : [];
        for (let k = 0; k < b.audioIds.length; k++) {
          const [tx] = await pipeline([["HGET", "tx", String(b.audioIds[k])]]);
          const e = parseEntry(tx);
          if (!e) continue;
          if (days > 0) {
            const exp = Date.now() + days * DAY;
            const key = Array.isArray(b.audioKeys) && b.audioKeys[k] ? String(b.audioKeys[k]) : clips[k] && clips[k].key ? String(clips[k].key) : String(a.ts) + "-" + (k + 1);
            cmds.push(["HSET", "audio", key, JSON.stringify({ url: e.url, t: Date.now(), exp })], ["ZADD", "audio_exp", String(exp), key]);
          } else { try { await del(e.url); } catch {} }
          cmds.push(["HDEL", "tx", String(b.audioIds[k])], ["ZREM", "tx_exp", String(b.audioIds[k])]);
        }
      }
      cmds.push(["HSET", "audits", String(a.ts), JSON.stringify(a)]);
      if (typeof b.transcript === "string" && b.transcript) cmds.push(["HSET", "scripts", String(a.ts), b.transcript.slice(0, 450000)]);
      const [cur] = await pipeline([["HGET", "last", key]]);
      const c = parse(cur);
      if (!notScored(a) && (!c || c.ts <= a.ts)) cmds.push(["HSET", "last", key, JSON.stringify({ ts: a.ts, total: a.total, sc: a.sc, date: a.date })]);
      await pipeline(cmds);
      if (Math.random() < 0.25) { try { await purgeExpired(pipeline, del); } catch {} } // now and then, remove recordings whose time is over
      bust();
      return Response.json({ ok: true, audit: a });
    }
    if (b.action === "delete" && Array.isArray(b.tss) && b.tss.length) {
      if (role !== "admin") return Response.json({ error: "admin only" }, { status: 403 });
      const tss = [...new Set(b.tss.map(String))].slice(0, 200), set = new Set(tss);
      const cmds = [], lastKeys = new Set();
      for (const ts of tss) {
        const [au, ad] = await pipeline([["HGET", "audits", ts], ["HGET", "audio", ts]]);
        const a = parse(au), e = parseEntry(ad);
        if (e) { try { await del(e.url); } catch {} } // the saved recording is deleted too
        // a combined audit keeps every call's recording - they all go with it
        if (a && Array.isArray(a.clips)) {
          for (const c of a.clips) {
            if (!c || !c.key || String(c.key) === String(ts)) continue;
            const [cr] = await pipeline([["HGET", "audio", String(c.key)]]);
            const ce = parseEntry(cr);
            if (ce) { try { await del(ce.url); } catch {} }
            cmds.push(["HDEL", "audio", String(c.key)], ["ZREM", "audio_exp", String(c.key)]);
          }
        }
        if (a && a.rep) lastKeys.add(String(a.rep).trim().toLowerCase());
      }
      cmds.push(["HDEL", "audits", ...tss], ["HDEL", "scripts", ...tss], ["HDEL", "audio", ...tss], ["ZREM", "audio_exp", ...tss]);
      // follow-ups of these audits go too
      const [tflat] = await pipeline([["HGETALL", "tasks"]]);
      const tids = [];
      for (let i = 1; i < (tflat || []).length; i += 2) { const t = parse(tflat[i]); if (t && set.has(String(t.auditTs))) tids.push(t.id); }
      if (tids.length) cmds.push(["HDEL", "tasks", ...tids]);
      // the per-agent "last audit" shortcut must not point at a deleted audit
      for (const k of lastKeys) {
        const [lr] = await pipeline([["HGET", "last", k]]);
        const l = parse(lr);
        if (l && set.has(String(l.ts))) cmds.push(["HDEL", "last", k]);
      }
      await pipeline(cmds);
      bust();
      return Response.json({ ok: true, deleted: tss.length, followups: tids.length });
    }
    if (b.action === "audits" && Array.isArray(b.audits) && b.audits.length) {
      if (role !== "admin") return Response.json({ error: "admin only" }, { status: 403 });
      const args = [];
      b.audits.filter((a) => a && a.ts).forEach((a) => { args.push(String(a.ts), JSON.stringify(a)); });
      if (args.length) await pipeline([["HSET", "audits", ...args]]);
      bust();
      return Response.json({ ok: true });
    }
    return Response.json({ error: "bad request" }, { status: 400 });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

