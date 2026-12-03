import { useState } from "react";

export default function TogetherHome({ templates, friends, sessions, start, join, resume }) {
  const [step, setStep] = useState("home");
  const [template, setTemplate] = useState(null);
  const [partner, setPartner] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    try {
      if (await start([partner], template, "todaysWorkout")) setStep("home");
    } finally { setBusy(false); }
  }

  return <section className="card">
    {step === "home" && <button onClick={() => setStep("templates")}>Start Together</button>}
    {step === "templates" && <><h3>Choose a workout template</h3>
      {templates.map(item => <button key={item.id} onClick={() => {
        setTemplate(item); setPartner(""); setStep("partner");
      }}>{item.name}</button>)}
      <button onClick={() => setStep("home")}>Cancel</button></>}
    {step === "partner" && <><h3>{template.name}</h3>
      <label>Choose a partner <select value={partner} onChange={e => setPartner(e.target.value)}>
        <option value="">Select a friend</option>
        {friends.map(friend => <option key={friend.userId} value={friend.userId}>{friend.name || friend.email}</option>)}
      </select></label>
      {!friends.length && <p>Add a friend in Friends &amp; Sessions to invite them.</p>}
      <button disabled={!partner || busy} onClick={send}>Send invitation</button>
      <button disabled={busy} onClick={() => setStep("templates")}>Back</button></>}
    {sessions.filter(item => !item.completedAt && item.participantId && ["accepted","pending"].includes(item.myStatus)).map(item =>
      <div className="friend-row" key={item.id}>{item.myStatus === "pending"
        ? <><span>{item.creatorName || item.creatorEmail} invited you to {item.title}</span>
          <button disabled={busy} onClick={async () => {
            setBusy(true);
            try { await join(item.participantId, "accepted"); } finally { setBusy(false); }
          }}>Join</button></>
        : <><strong>{item.title}</strong><button onClick={() => resume(item)}>Resume workout</button></>}
      </div>)}
  </section>;
}
