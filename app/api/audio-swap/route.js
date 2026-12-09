import { createHmac, timingSafeEqual } from "crypto";
import { configured, pipeline, roleOf, parse } from "../../../lib/db";
import { parseEntry } from "../../../lib/audio";

export const dynamic = "force-dynamic";

// One-off migration helper: point a saved recording at a new (smaller) file.
// It changes ONLY the audio entry; the audit record is never touched.
const secret = () => process.env.AUDIO_SECRET || process.env.DASH_PASSWORD || process.env.KV_REST_API_TOKEN || "open";
const swapKey = () => createHmac("sha256", secret()).update("audio-swap-v1").digest("hex");
const keyOk = (given) => {
  const a = Buffer.from(String(given || ""));
  const b = Buffer.from(swapKey());
  return a.length === b.length && timingSafeEqual(a, b);
};

// admin asks for the key once (used by the migration script)
export async function GET(req) {
  if (!req.headers.has("x-pass") || roleOf(req) !== "admin") return Response.json({ error: "locked" }, { status: 401 });
  if (!configured()) return Response.json({ error: "Database not connected" }, { status: 501 });
  return Response.json({ key: swapKey() });
}

export async function POST(req) {
  if (!keyOk(req.headers.get("x-swap-key"))) return Response.json({ error: "locked" }, { status: 401 });
  if (!configured()) return Response.json({ error: "Database not connected" }, { status: 501 });
  try {
    const b = await req.json();
    const ts = String(b.ts || "");
    const url = String(b.url || "");
    if (!ts || !/^https:\/\/([a-z0-9.-]+\.public\.blob\.vercel-storage\.com|call-audio\.pages\.dev)\/.+/.test(url)) {
      return Response.json({ error: "ts and a blob url are required" }, { status: 400 });
    }
    const [raw] = await pipeline([["HGET", "audio", ts]]);
    const e = parseEntry(raw);
    if (!e) return Response.json({ error: "no recording saved for this ts" }, { status: 404 });
    if (e.url === url) return Response.json({ ok: true, unchanged: true, ts });
    const next = { ...e, url, t: Date.now(), prev: e.url };
    await pipeline([["HSET", "audio", ts, JSON.stringify(next)]]);
    return Response.json({ ok: true, ts, previous: e.url, now: url });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
