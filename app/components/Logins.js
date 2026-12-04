"use client";
import { useEffect, useState } from "react";
import { api, setPass } from "./data";

const post = async (body) => {
  const r = await api("/api/store", { method: "POST", body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Failed (" + r.status + ")");
  return j;
};
const PROV = [["gemini", "Gemini (Google AI Studio)"], ["groq", "Groq"], ["openrouter", "OpenRouter"]];

export default function Logins({ centers }) {
  const [info, setInfo] = useState(null), [msg, setMsg] = useState(""), [err, setErr] = useState("");
  const [op, setOp] = useState(""), [nu, setNu] = useState({ id: "", center: "", password: "" });
  const [kv, setKv] = useState({});
  const load = () => post({ action: "auth-info" }).then(setInfo).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const run = async (body, ok, after) => {
    setErr(""); setMsg("");
    try { await post(body); setMsg(ok); if (after) after(); await load(); } catch (e) { setErr(e.message); }
  };
  if (!info) return <div className="c"><h3 style={{ marginTop: 0 }}>Logins and AI keys</h3><p className="muted">{err || "Loading..."}</p></div>;
  const kset = (c, s, f, v) => setKv((o) => ({ ...o, [c + "|" + s]: { ...(o[c + "|" + s] || { provider: "gemini", key: "" }), [f]: v } }));
  return (
    <div className="c" id="logins">
      <h3 style={{ marginTop: 0 }}>Logins and AI keys</h3>
      <p className="muted" style={{ marginTop: 0 }}>The owner password opens everything. Each centre gets up to 2 logins (ID + password): they see only their own centre and can run audits for it. Passwords are stored scrambled and can never be shown again - set a new one if it is forgotten.</p>
      {msg && <p style={{ color: "var(--good)" }}>{msg}</p>}{err && <p style={{ color: "var(--bad)" }}>{err}</p>}

      <h4>1. Owner password {info.ownerSet ? <span className="tag on1">set</span> : <span className="tag warn1">not set - the app is still open to everyone</span>}</h4>
      <div className="row">
        <input type="password" placeholder={info.ownerSet ? "New owner password (min 8)" : "Choose owner password (min 8)"} value={op} onChange={(e) => setOp(e.target.value)} />
        <button disabled={op.length < 8} onClick={() => { if (!info.ownerSet && !confirm("After this, everyone needs a login. You stay signed in on this device. Continue?")) return; run({ action: "auth-owner", password: op }, "Owner password saved. Sign in with ID owner (or just the password).", () => { setPass("owner:" + op); setOp(""); }); }}>{info.ownerSet ? "Change" : "Save and lock the app"}</button>
      </div>
      {info.envOwner && <p className="muted" style={{ fontSize: 13 }}>A backup owner password is also set on the server (always works), so you can never be locked out.</p>}

      <h4>2. Centre logins</h4>
      {info.users.length === 0 && <p className="muted">No centre logins yet.</p>}
      {info.users.map((u) => <div className="row" key={u.id}><b>{u.id}</b><span className="muted">{u.center}</span>
        <input type="password" placeholder="New password" value={kv["pw|" + u.id] ? kv["pw|" + u.id].key : ""} onChange={(e) => kset("pw", u.id, "key", e.target.value)} />
        <button className="ghost" disabled={!(kv["pw|" + u.id] && kv["pw|" + u.id].key.length >= 6)} onClick={() => run({ action: "auth-user", id: u.id, center: u.center, password: kv["pw|" + u.id].key }, "Password changed for " + u.id, () => kset("pw", u.id, "key", ""))}>Change password</button>
        <button className="ghost" onClick={() => confirm("Delete login " + u.id + "?") && run({ action: "auth-deluser", id: u.id }, "Deleted " + u.id)}>Delete</button></div>)}
      <div className="row">
        <input placeholder="Login ID, e.g. mumbai1" value={nu.id} onChange={(e) => setNu({ ...nu, id: e.target.value })} />
        <select value={nu.center} onChange={(e) => setNu({ ...nu, center: e.target.value })}><option value="">Centre...</option>{centers.map((c) => <option key={c}>{c}</option>)}</select>
        <input type="password" placeholder="Password (min 6)" value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} />
        <button disabled={!nu.id || !nu.center || nu.password.length < 6} onClick={() => run({ action: "auth-user", ...nu }, "Login " + nu.id + " saved", () => setNu({ id: "", center: nu.center, password: "" }))}>Add login</button>
      </div>

      <h4>3. Shared AI key pool (all centres, free keys only)</h4>
      <p className="muted" style={{ marginTop: 0 }}>Add as many free keys as you have (up to 20). Audits rotate through them and skip a key for a while when its limit is used up. Keys of different Google projects have separate free limits; several keys of the same project share one. Keys are never shown again (only the last 4 characters).</p>
      {(info.pool || []).map((x, i) => <div className="row" key={i}><span className="tag on1">{x.p} ...{x.tail}</span><button className="ghost" onClick={() => run({ action: "auth-delpool", index: i }, "Key removed")}>Remove</button></div>)}
      <div className="row">
        <select value={(kv["pool|0"] || { provider: "gemini" }).provider} onChange={(e) => kset("pool", 0, "provider", e.target.value)}>{PROV.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
        <input type="password" autoComplete="off" placeholder="Paste key" value={(kv["pool|0"] || { key: "" }).key} onChange={(e) => kset("pool", 0, "key", e.target.value)} />
        <button disabled={!kv["pool|0"] || kv["pool|0"].key.length < 15} onClick={() => run({ action: "auth-pool", provider: kv["pool|0"].provider, key: kv["pool|0"].key }, "Key added to the pool", () => kset("pool", 0, "key", ""))}>Add to pool</button>
      </div>

      <h4>4. Optional: keys only for one centre (2 per centre)</h4>
      <p className="muted" style={{ marginTop: 0 }}>A centre's audits use its own keys first, then the shared ones. Keys are stored on the server and never shown again (only the last 4 characters).</p>
      {centers.map((c) => <div key={c} style={{ margin: "8px 0" }}><b>{c}</b>
        {[0, 1].map((s) => { const cur = (info.keys[c] || [])[s], f = kv[c + "|" + s] || { provider: "gemini", key: "" };
          return <div className="row" key={s}>
            <span className="muted">Key {s + 1}</span>
            {cur ? <><span className="tag on1">{cur.p} ...{cur.tail}</span><button className="ghost" onClick={() => run({ action: "auth-delkey", center: c, slot: s }, "Key removed")}>Remove</button></> :
              <><select value={f.provider} onChange={(e) => kset(c, s, "provider", e.target.value)}>{PROV.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
                <input type="password" autoComplete="off" placeholder="Paste key" value={f.key} onChange={(e) => kset(c, s, "key", e.target.value)} />
                <button disabled={f.key.length < 15} onClick={() => run({ action: "auth-key", center: c, slot: s, provider: f.provider, key: f.key }, "Key saved for " + c, () => kset(c, s, "key", ""))}>Save key</button></>}
          </div>; })}
      </div>)}
    </div>
  );
}
