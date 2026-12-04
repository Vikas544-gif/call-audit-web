import { configured, pipeline, authOf, loadAuth, bustAuth, hashPw, newSalt, AUTH_KEY, CKEYS_KEY, protectedApp, parse } from "../../../lib/db";
import { infoOf, norm } from "../../../lib/filters";
import { cmpOf } from "../../../lib/cmp";
import { del } from "@vercel/blob";
import { parseEntry, purgeExpired, DAY } from "../../../lib/audio";
import { MCFG, OWNERS_V, DEFAULT_PARAMS, applyOwners, notScored } from "../../../lib/defaults";

export const dynamic = "force-dynamic";

const KEYS = ["params3", "centers", "amap", "mcfg3", "auditors"];

// short-lived per-instance cache: with several people opening pages at once the same data
// is read over and over within seconds; a few seconds of freshness is plenty for a dashboard
const CACHE_TTL = 8000;
const cache = {};
const bust = () => { Object.keys(cache).forEach((k) => { cache[k] = null; }); };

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
  return o;
}

// a centre login sees only its own centre: agents, audits and a stripped-down config. Done on the server, so the API itself never returns other centres.
function forCenter(body, center, audits) {
  const mine = (x) => norm(x) === norm(center);
  const amap = (body.amap || []).filter((a) => mine(a.center)).map(({ email, tlEmail, trainerEmail, ...rest }) => rest);
  const c = body.mcfg3 || {};
  const out = { ...body, centers: [center], amap, auditors: [], mcfg3: { auto: c.auto, weakPct: c.weakPct, passPct: c.passPct, calib: c.calib, mand: c.mand, delayOn: c.delayOn, delaySec: c.delaySec, delayPct: c.delayPct, delayParam: c.delayParam } };
  delete out.audits;
  if (audits) out.audits = audits.filter((a) => (a.owner ? mine(a.owner) : mine(infoOf(body.amap || [], a).center)));
  return out;
}

export async function GET(req) {
  const au = await authOf(req);
  const role = au && au.role, center = au && au.center;
  if (!role) return Response.json({ error: "locked" }, { status: 401 });
  if (!configured()) return Response.json({ configured: false, role });
  const scope = new URL(req.url).searchParams.get("scope");
  const ckey = (scope === "audit" ? "audit" : "full") + "|" + role + "|" + (center || "");
  const hit = cache[ckey];
  if (hit && Date.now() - hit.t < CACHE_TTL) return Response.json(hit.body);
  try {
    if (scope === "audit") {
      const o = await readCfg();
      const amap = (o.amap || []).map(({ email, tlEmail, trainerEmail, ...rest }) => rest);
      const c = o.mcfg3 || {};
      const mcfg3 = { auto: c.auto, weakPct: c.weakPct, calib: c.calib, mand: c.mand, delayOn: c.delayOn, delaySec: c.delaySec, delayPct: c.delayPct, delayParam: c.delayParam };
      let body = { configured: true, role, params3: o.params3, centers: o.centers, amap, mcfg3, auditors: o.auditors || [] };
      if (role === "center") body = { ...forCenter({ ...body, amap: o.amap || [] }, center), configured: true, role, center };
      cache[ckey] = { t: Date.now(), body };
      return Response.json(body);
    }
    if (role !== "admin" && role !== "center") return Response.json({ error: "admin only" }, { status: 403 });
    // audits and config are fetched at the same time (one wait instead of two)
    const [[flat], o] = await Promise.all([pipeline([["HGETALL", "audits"]]), readCfg()]);
    const audits = [];
    for (let i = 1; i < (flat || []).length; i += 2) { const a = parse(flat[i]); if (a) audits.push(a); }
    audits.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    let body = { configured: true, role, protected: protectedApp(), audits, ...o };
    if (role === "center") body = { ...forCenter(body, center, audits), configured: true, role, center, protected: true };
    cache[ckey] = { t: Date.now(), body };
    return Response.json(body);
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(req) {
  const au = await authOf(req);
  const role = au && au.role;
  if (!role) return Response.json({ error: "locked" }, { status: 401 });
  if (!configured()) return Response.json({ configured: false });
  try {
    const b = await req.json();
    if (b.action === "set" && KEYS.includes(b.key)) {
      if (role !== "admin") return Response.json({ error: "admin only" }, { status: 403 });
      await pipeline([["SET", b.key, JSON.stringify(b.value)]]);
      bust();
      return Response.json({ ok: true });
    }
    if (b.action === "audit" && b.audit && b.audit.ts && b.audit.rep) {
      const a = b.audit;
      if (role === "center") { a.owner = au.center; a.center = au.center; } // a centre can only save audits into its own centre
      else if (role !== "admin" && role !== "auditor") return Response.json({ error: "admin only" }, { status: 403 });
      if (role === "center") {
        const [ex] = await pipeline([["HGET", "audits", String(a.ts)]]);
        const old = parse(ex);
        if (old && !(old.owner && norm(old.owner) === norm(au.center))) return Response.json({ error: "not allowed" }, { status: 403 });
      }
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
    // ---- logins and per-centre AI keys (owner only). Keys and passwords are never sent back. ----
    if (typeof b.action === "string" && b.action.startsWith("auth-")) {
      if (role !== "admin") return Response.json({ error: "owner only" }, { status: 403 });
      const a = await loadAuth();
      const [kraw] = await pipeline([["GET", CKEYS_KEY]]);
      const ck = parse(kraw) || {};
      const saveA = async () => { await pipeline([["SET", AUTH_KEY, JSON.stringify(a)]]); bustAuth(); };
      const PROV = ["gemini", "groq", "openrouter"];
      if (b.action === "auth-info") {
        return Response.json({ ownerSet: Boolean(a.owner), envOwner: Boolean(process.env.DASH_PASSWORD), users: a.users.map((u) => ({ id: u.id, center: u.center })),
          pool: (ck["*"] || []).map((x) => ({ p: x.p, tail: String(x.k).slice(-4) })),
          keys: Object.fromEntries(Object.entries(ck).filter(([c]) => c !== "*").map(([c, l]) => [c, (l || []).map((x) => ({ p: x.p, tail: String(x.k).slice(-4) }))])) });
      }
      if (b.action === "auth-owner") {
        if (String(b.password || "").length < 8) return Response.json({ error: "Owner password must be at least 8 characters" }, { status: 400 });
        const salt = newSalt(); a.owner = { salt, hash: hashPw(b.password, salt) };
        await saveA(); return Response.json({ ok: true });
      }
      if (b.action === "auth-user") {
        const id = String(b.id || "").trim().toLowerCase(), center = String(b.center || "").trim(), pw = String(b.password || "");
        if (!/^[a-z0-9._-]{2,30}$/.test(id) || id === "owner") return Response.json({ error: "ID: 2-30 letters/numbers, no spaces (\"owner\" is reserved)" }, { status: 400 });
        if (!center) return Response.json({ error: "Pick a centre" }, { status: 400 });
        if (pw.length < 6) return Response.json({ error: "Password must be at least 6 characters" }, { status: 400 });
        if (!a.owner && !process.env.DASH_PASSWORD) return Response.json({ error: "Set the owner password first" }, { status: 400 });
        const salt = newSalt(), rec = { id, center, salt, hash: hashPw(pw, salt) };
        const ix = a.users.findIndex((u) => u.id === id);
        if (ix >= 0) a.users[ix] = rec;
        else { if (a.users.filter((u) => norm(u.center) === norm(center)).length >= 2) return Response.json({ error: "Max 2 logins per centre" }, { status: 400 }); a.users.push(rec); }
        await saveA(); bust(); return Response.json({ ok: true });
      }
      if (b.action === "auth-deluser") { a.users = a.users.filter((u) => u.id !== String(b.id || "").toLowerCase()); await saveA(); bust(); return Response.json({ ok: true }); }
      if (b.action === "auth-key") {
        const center = String(b.center || "").trim(), k = String(b.key || "").trim(), slot = b.slot === 1 ? 1 : 0;
        if (!center || !PROV.includes(b.provider) || k.length < 15 || /\s/.test(k)) return Response.json({ error: "Check the centre, provider and key" }, { status: 400 });
        const l = ck[center] || []; l[slot] = { p: b.provider, k }; ck[center] = l.filter(Boolean);
        await pipeline([["SET", CKEYS_KEY, JSON.stringify(ck)]]); return Response.json({ ok: true });
      }
      if (b.action === "auth-pool") {
        const k = String(b.key || "").trim();
        if (!PROV.includes(b.provider) || k.length < 15 || /\s/.test(k)) return Response.json({ error: "Check the provider and key" }, { status: 400 });
        const l = ck["*"] || [];
        if (l.length >= 20) return Response.json({ error: "Pool is full (20 keys)" }, { status: 400 });
        if (l.some((x) => x.k === k)) return Response.json({ error: "This key is already in the pool" }, { status: 400 });
        l.push({ p: b.provider, k }); ck["*"] = l;
        await pipeline([["SET", CKEYS_KEY, JSON.stringify(ck)]]); return Response.json({ ok: true });
      }
      if (b.action === "auth-delpool") {
        const l = ck["*"] || []; l.splice(Number(b.index), 1); ck["*"] = l;
        await pipeline([["SET", CKEYS_KEY, JSON.stringify(ck)]]); return Response.json({ ok: true });
      }
      if (b.action === "auth-delkey") {
        const center = String(b.center || "").trim(); const l = ck[center] || []; l.splice(b.slot === 1 ? 1 : 0, 1); ck[center] = l;
        await pipeline([["SET", CKEYS_KEY, JSON.stringify(ck)]]); return Response.json({ ok: true });
      }
      return Response.json({ error: "bad request" }, { status: 400 });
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

