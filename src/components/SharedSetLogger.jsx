import { useLayoutEffect, useRef, useState } from "react";
import { formatSharedSet, nextLoggedSets, readSetDraft, setDraftKey, writeSetDraft } from "../lib/sharedWorkout";

export default function SharedSetLogger({
  userId, sessionId, participantId, exercise, savedSets, previousSets, onSave, onSavingChange, disabled,
}) {
  const cardio = exercise.tracking === "cardio";
  const label = cardio ? "activity" : "set";
  const draftKey = setDraftKey(userId, sessionId, participantId, exercise.id);
  const [storedDraft, setStoredDraft] = useState(() => readSetDraft(window.localStorage, draftKey));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const draft = storedDraft?.index <= savedSets.length ? storedDraft : null;
  const index = draft?.index ?? savedSets.length;
  const empty = cardio ? { duration: "", distance: "" } : { weight: "", reps: "" };
  const input = draft?.values ?? empty;
  const repeatSource = savedSets[index - 1] ?? previousSets[index] ?? previousSets.at(-1);
  const rows = Math.max(previousSets.length, savedSets.length, index + 1);

  const [nextIndex, setNextIndex] = useState(null);
  const nextLabel = useRef(null);
  const pendingReveal = useRef(null);
  const isNext = nextIndex === index && index === savedSets.length;

  useLayoutEffect(() => () => pendingReveal.current?.abort(), []);
  useLayoutEffect(() => {
    const intent = pendingReveal.current;
    if (!intent || !isNext || saving) return;
    const marker = nextLabel.current;
    const input = marker?.parentElement.querySelector("input");
    const viewport = window.visualViewport;
    const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
    const active = document.activeElement;
    if (!intent.signal.aborted && input && !document.hidden && document.hasFocus()
        && (active === document.body || active === null) && window.innerWidth <= 768) {
      const delta = input.getBoundingClientRect().bottom + 12 - bottom;
      if (delta > 0 && delta < bottom / 2) {
        window.scrollBy({ top: delta, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      }
    }
    intent.abort();
    pendingReveal.current = null;
  }, [isNext, nextIndex, saving]);

  function updateDraft(next) {
    setStoredDraft(next);
    writeSetDraft(window.localStorage, draftKey, next);
  }

  async function logSet(event) {
    event.preventDefault();
    if (saving || disabled) return;
    const updated = nextLoggedSets(savedSets, index, input, cardio);
    if (!updated) {
      setError(cardio ? "Enter a positive duration and an optional distance." : "Enter a weight and a whole number of reps.");
      return;
    }
    const append = index === savedSets.length;
    pendingReveal.current?.abort();
    pendingReveal.current = null;
    const submit = event.currentTarget.querySelector("[type=submit]");
    const bounds = submit.getBoundingClientRect();
    if (append && !document.hidden && document.hasFocus() && bounds.bottom > 0 && bounds.top < window.innerHeight) {
      const intent = new AbortController();
      pendingReveal.current = intent;
      const cancel = () => intent.abort();
      window.addEventListener("blur", cancel, { signal: intent.signal });
      for (const name of ["pointerdown","keydown","input","focusin","wheel","touchmove","scroll","visibilitychange"]) {
        window.addEventListener(name, cancel, { capture: true, passive: true, signal: intent.signal });
      }
    }
    setNextIndex(null);
    setError("");
    setSaving(true);
    onSavingChange(1);
    try {
      if (await onSave(sessionId, participantId, exercise.id, updated)) {
        updateDraft(null);
        if (append) setNextIndex(index + 1);
      }
      else {
        pendingReveal.current?.abort();
        setError("Not logged. Your draft is still here; try again.");
      }
    } finally {
      setSaving(false);
      onSavingChange(-1);
    }
  }

  const fields = cardio
    ? [["duration", "Minutes", "any"], ["distance", "Distance (km)", "any"]]
    : [["weight", "Weight (kg)", "any"], ["reps", "Reps", "1"]];

  return <form className="shared-set-form" onSubmit={logSet}>
    <div className="shared-set-grid" aria-label={`Logging for ${exercise.name}`}>
      <strong>#</strong><strong>Last time</strong><strong>Today</strong>
      {Array.from({ length: rows }, (_, i) => <div className="shared-set-row" key={i}>
        <span>{i + 1}</span>
        <span>{formatSharedSet(previousSets[i], cardio)}</span>
        {i === index ? <div className="shared-set-inputs">
          {isNext && <strong className="shared-next-label" ref={nextLabel} role="status">Next {label} · {i + 1}</strong>}
          {fields.map(([name, text, step]) => <input
            key={name}
            type="number"
            step={step}
            min={name === "reps" ? 1 : 0}
            inputMode={name === "reps" ? "numeric" : "decimal"}
            placeholder={text}
            aria-label={`${exercise.name} ${label} ${i + 1}: ${text}`}
            disabled={disabled || saving}
            value={input[name] ?? ""}
            onChange={(event) => updateDraft({ index, values: { ...input, [name]: event.target.value } })}
          />)}
          {repeatSource && <button type="button" disabled={disabled || saving}
            onClick={() => updateDraft({ index, values: { ...empty, ...repeatSource } })}>
            {cardio ? "Repeat Last Activity" : "Repeat Last Set"}
          </button>}
          <button type="submit" className="save-button" disabled={disabled || saving}>{saving ? "Logging…" : i < savedSets.length ? "Save edit" : `Log ${label}`}</button>
          {draft && <button type="button" disabled={disabled || saving} onClick={() => updateDraft(null)}>Discard draft</button>}
        </div> : savedSets[i] ? <div className="shared-set-saved">
          <span>{formatSharedSet(savedSets[i], cardio)} ✓</span>
          <button type="button" disabled={disabled || saving || Boolean(draft)} onClick={() => updateDraft({ index: i, values: savedSets[i] })}>Edit</button>
        </div> : <span>—</span>}
      </div>)}
    </div>
    {error && <p className="form-help" role="alert">{error}</p>}
  </form>;
}
