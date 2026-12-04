import { createHmac, timingSafeEqual } from "crypto";

// Key used by the Google Apps Script that copies recordings into Google Drive. It is derived from the server secret,
// so there is nothing new to set up in Vercel. Only an admin can read it (Recordings archive page).
const secret = () => process.env.AUDIO_SECRET || process.env.DASH_PASSWORD || process.env.KV_REST_API_TOKEN || "open";
export const archiveToken = () => createHmac("sha256", secret()).update("recordings-archive-v1").digest("hex");
export function archiveAuth(req) {
  const t = req.headers.get("x-archive-key") || new URL(req.url).searchParams.get("key") || "";
  const a = Buffer.from(archiveToken()), b = Buffer.from(String(t));
  return a.length === b.length && timingSafeEqual(a, b);
}
