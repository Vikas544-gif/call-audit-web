import { randomBytes, scryptSync, timingSafeEqual, createHash } from "crypto";

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const configured = () => Boolean(URL_ && TOKEN);

export async function pipeline(cmds) {
  const r = await fetch(`${URL_}/pipeline`, {
    method: "POST",
    cache: "no-store", // database answers must never be cached by Next.js
    headers: { Authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(cmds),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Database error");
  return j.map((x) => {
    if (x.error) throw new Error(x.error);
    return x.result;
  });
}

export async function getJson(key) {
  const [v] = await pipeline([["GET", key]]);
  try { return v ? JSON.parse(v) : null; } catch { return null; }
}

// admin (DASH_PASSWORD) = everything. auditor (AUDIT_PASSWORD) = audit page only.
// If DASH_PASSWORD is not set the app is open to anyone with the link.
// ---- logins ----
// Owner password + centre logins (ID + password) live in KV (hashed). Preview/non-production deployments use a
// separate "pv:" key so testing a preview can never lock the live app.
const NS = process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production" ? "pv:" : "";
export const AUTH_KEY = NS + "auth", CKEYS_KEY = NS + "ckeys";
export const hashPw = (pw, salt) => scryptSync(String(pw), salt, 32, { N: 4096 }).toString("hex");
export const newSalt = () => randomBytes(12).toString("hex");
const okPw = (pw, o) => { try { return Boolean(o && o.hash) && timingSafeEqual(Buffer.from(hashPw(pw, o.salt), "hex"), Buffer.from(o.hash, "hex")); } catch { return false; } };
let authCache = null;
export const bustAuth = () => { authCache = null; okCache.clear(); };
export async function loadAuth() {
  if (authCache && Date.now() - authCache.t < 5000) return authCache.v;
  let v = { owner: null, users: [] };
  try { const [raw] = await pipeline([["GET", AUTH_KEY]]); const o = parse(raw); if (o) v = { owner: o.owner || null, users: o.users || [] }; } catch {}
  authCache = { t: Date.now(), v };
  return v;
}
const okCache = new Map(); // successful logins are remembered for 30 s so scrypt runs once, not on every request
export const protectedApp = () => Boolean(process.env.DASH_PASSWORD) || Boolean(authCache && authCache.v.owner);
// -> { role: "admin" | "auditor" | "center", center? } or null
export async function authOf(req, given) {
  const raw = String(given != null ? given : (req && req.headers.get("x-pass")) || "");
  const env = process.env.DASH_PASSWORD, audp = process.env.AUDIT_PASSWORD;
  const a = await loadAuth();
  if (!env && !a.owner && !a.users.length) return { role: "admin" }; // nothing set up yet: open, as before
  if (!raw) return null;
  if (env && raw === env) return { role: "admin" }; // always-working owner password (Vercel env): the way back in
  if (audp && raw === audp) return { role: "auditor" };
  const ck = createHash("sha256").update(raw).digest("hex");
  const hit = okCache.get(ck);
  if (hit && Date.now() - hit.t < 30000) return hit.v;
  const i = raw.indexOf(":");
  const id = i > 0 ? raw.slice(0, i).trim().toLowerCase() : "", pw = i > 0 ? raw.slice(i + 1) : raw;
  let res = null;
  if (a.owner && (((!id || id === "owner") ? okPw(pw, a.owner) : okPw(raw, a.owner)))) res = { role: "admin" };
  if (!res && id) { const u = a.users.find((x) => x.id === id); if (u && okPw(pw, u)) res = { role: "center", center: u.center, id: u.id }; }
  if (res) { if (okCache.size > 200) okCache.clear(); okCache.set(ck, { t: Date.now(), v: res }); }
  return res;
}
export async function roleOf(req, given) { const a = await authOf(req, given); return a ? a.role : null; }

export const parse = (v) => { try { return v ? JSON.parse(v) : null; } catch { return null; } };

export const newId = () => randomBytes(9).toString("hex");
