import { useId, useState } from "react";

export function ExerciseFold({ name, done, onChange, disabled, children }) {
  const panel = useId();
  return <>
    {done && <p className="completed-label">Done</p>}
    <div id={panel} hidden={done}>{children}</div>
    <button type="button" aria-controls={panel} aria-expanded={!done}
      aria-label={`${done ? "Reopen" : "Finish"} ${name}`}
      disabled={disabled} onClick={() => onChange(!done)}>
      {done ? "Reopen exercise" : "Finish exercise"}
    </button>
  </>;
}

export function SharedExerciseFold({ storageKey, ...props }) {
  const [done, setDone] = useState(() => {
    try { return localStorage.getItem(storageKey) === "done"; }
    catch { return false; }
  });
  function change(next) {
    setDone(next);
    try {
      if (next) localStorage.setItem(storageKey, "done");
      else localStorage.removeItem(storageKey);
    } catch { /* Folding still works when browser storage is unavailable. */ }
  }
  return <ExerciseFold {...props} done={done} onChange={change} />;
}
