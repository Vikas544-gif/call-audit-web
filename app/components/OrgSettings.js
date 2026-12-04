"use client";
// Settings block for the Hierarchy page: centre heads, quality manager, trainers, and which centre each auditor sits in.
// Saved inside the existing settings record (mcfg.org), nothing new in the database.
// Starting names (from the quality team's hierarchy sheet); used until someone edits the names in Settings.
const D = {
  heads: [
    { name: "Akil Jariwala", email: "akil@gmail.com", center: "" },
    { name: "Edwin Thomas", email: "edwin.thomas@researchandranking.com", center: "" },
    { name: "Pravin Chijwani", email: "pravin.chijwani@equentis.com", center: "" },
    { name: "Aakash Jangam", email: "aakash.jangam@researchandranking.com", center: "" },
  ],
  qm: { name: "Francis", email: "francis@infinityservicesindia.com" },
  trainers: [
    { name: "Francis", email: "francis@infinityservicesindia.com", center: "Thane" },
    { name: "Priyanka More", email: "priyanka@infinityservicesindia.com", center: "Navi Mumbai" },
    { name: "Sreerag Poothoute", email: "sreerag@infinityservicesindia.com", center: "Pune" },
    { name: "Vishakha Mehta", email: "vishakha@infinityservicesindia.com", center: "Malad" },
  ],
  qaPeople: [
    { name: "Nitin Awal", email: "nitin@infinityservicesindia.com", center: "Thane" },
    { name: "Nandini Jena", email: "nandini@infinityservicesindia.com", center: "Navi Mumbai" },
    { name: "Neha Pillay", email: "neha.p@infinityservicesindia.com", center: "Pune" },
    { name: "Vishakha Mehta", email: "vishakha@infinityservicesindia.com", center: "Malad" },
  ],
};
export const orgOf = (mcfg) => {
  const o = (mcfg && mcfg.org) || {};
  return {
    heads: o.heads && o.heads.length ? o.heads : D.heads,
    qm: o.qm && o.qm.name ? o.qm : D.qm,
    trainers: o.trainers && o.trainers.length ? o.trainers : D.trainers,
    qa: o.qa || {},
    qaPeople: D.qaPeople,
  };
};

export default function OrgSettings({ S }) {
  const { mcfg, centers } = S;
  const org = orgOf(mcfg);
  const save = (next, now) => S.saveCfg({ ...mcfg, org: { ...org, ...next } }, now);
  const cs = centers || [];
  const list = (key, blank) => (
    <div>
      {org[key].map((x, i) => (
        <div className="row" key={i} style={{ marginBottom: 6 }}>
          <input placeholder="Name" value={x.name || ""} onChange={(e) => save({ [key]: org[key].map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) })} />
          <input placeholder="Email (optional)" value={x.email || ""} onChange={(e) => save({ [key]: org[key].map((y, j) => (j === i ? { ...y, email: e.target.value } : y)) })} style={{ minWidth: 220 }} />
          <select value={x.center || ""} onChange={(e) => save({ [key]: org[key].map((y, j) => (j === i ? { ...y, center: e.target.value } : y)) }, true)}>
            <option value="">Centre: none</option>{cs.map((c) => <option key={c}>{c}</option>)}
          </select>
          <button className="g" onClick={() => save({ [key]: org[key].filter((_, j) => j !== i) }, true)}>Remove</button>
        </div>))}
      <button className="g" onClick={() => save({ [key]: [...org[key], blank] }, true)}>+ Add</button>
    </div>
  );
  return (
    <div className="c">
      <h3 style={{ marginTop: 0 }}>Organisation (Hierarchy page)</h3>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>Names for the Hierarchy page. TLs and agents come from the agent mapping. A TL sits under the trainer whose email is saved against that TL's agents. Emails are shown to admins only.</p>
      <div className="muted" style={{ margin: "8px 0 4px" }}>Quality Manager</div>
      <div className="row" style={{ marginBottom: 12 }}>
        <input placeholder="Name" value={org.qm.name || ""} onChange={(e) => save({ qm: { ...org.qm, name: e.target.value } })} />
        <input placeholder="Email (optional)" value={org.qm.email || ""} onChange={(e) => save({ qm: { ...org.qm, email: e.target.value } })} style={{ minWidth: 220 }} />
      </div>
      <div className="muted" style={{ margin: "8px 0 4px" }}>Centre Heads (centre is optional)</div>
      {list("heads", { name: "", email: "", center: "" })}
      <div className="muted" style={{ margin: "14px 0 4px" }}>Trainers (email must match the Trainer email used in the agent mapping)</div>
      {list("trainers", { name: "", email: "", center: cs[0] || "" })}
      <div className="muted" style={{ margin: "14px 0 4px" }}>Quality Auditor centre</div>
      <div className="row">{(S.auditors || []).map((a) => (
        <label key={a} style={{ display: "flex", gap: 6, alignItems: "center" }}>{a}
          <select value={org.qa[a] || ""} onChange={(e) => save({ qa: { ...org.qa, [a]: e.target.value } }, true)}><option value="">none</option>{cs.map((c) => <option key={c}>{c}</option>)}</select>
        </label>))}
        {!(S.auditors || []).length && <span className="muted">No auditors added yet.</span>}
      </div>
    </div>
  );
}
