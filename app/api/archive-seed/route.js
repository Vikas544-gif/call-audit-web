import { pipeline } from "../../../lib/db";
// TEST COPY ONLY (feedback-test branch). Adds a demo recording so the Drive copy can be tried. Not part of the live release.
export const dynamic = "force-dynamic";
export async function POST(req) {
  const b = await req.json();
  if (!b.ts || !/^https:\/\//.test(b.url || "")) return Response.json({ error: "bad" }, { status: 400 });
  await pipeline([["HSET", "audio", String(b.ts), JSON.stringify({ url: b.url, t: Date.now(), exp: Date.now() + 86400000 })]]);
  return Response.json({ ok: true });
}
