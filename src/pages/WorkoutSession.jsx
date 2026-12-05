import { SharedExerciseFold } from "../components/ExerciseFold";
import { useEffect, useMemo, useState } from "react";
import { exerciseDatabase } from "../data/exerciseDatabase";
import { exerciseImages } from "../data/exerciseImages";
import SharedSetLogger from "../components/SharedSetLogger";
import { formatSharedSet, readSetDraft, readSharedWorkoutRoute, setDraftKey, setSharedWorkoutRoute, sharedExerciseStatus, sharedSessionProgress } from "../lib/sharedWorkout";

function WorkoutSession({ session, userId, ownHistory, participants, results, previousResults, personalRecords, sessionNotes, addSessionNote, lastUpdated, saveSessionResult, setExerciseSkipped, setMyReady, finishSession, updateSessionExercises, canEditExercises, setCurrentScreen }) {
  const accepted = participants.filter((participant) => participant.status === "accepted");
  const [participantId, setParticipantId] = useState(userId);
  const [onePhone, setOnePhone] = useState(false);
  const [pendingSaves, setPendingSaves] = useState(0);
  const [skipBusy, setSkipBusy] = useState(false);
  const exercises = useMemo(() => session.exerciseIds.map((id) => exerciseDatabase.find((item) => item.id === id)).filter(Boolean), [session.exerciseIds]);
  const [exerciseToAdd, setExerciseToAdd] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [showSummary, setShowSummary] = useState(false);
  const [resumeExercise] = useState(() => readSharedWorkoutRoute(window.location.hash)?.exerciseId);
  const activeParticipantId = onePhone && accepted.some((participant) => participant.userId === participantId) ? participantId : userId;
  const activePerson = accepted.find((participant) => participant.userId === activeParticipantId);

  useEffect(() => {
    if (resumeExercise == null) return undefined;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(`session-exercise-${resumeExercise}`)?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [resumeExercise]);

  function selectExercise(id) {
    if (!isFinished) setSharedWorkoutRoute(session.id, id);
    document.getElementById(`session-exercise-${id}`)?.scrollIntoView({ block: "start" });
  }

  const isFinished = Boolean(session.completedAt);
  const resultFor = (personId, exerciseId) => results.find((result) =>
    result.participantId === personId && result.exerciseId === exerciseId
  );
  const previousResult = (personId, exerciseId) => previousResults.find((result) => result.participantId === personId && result.exerciseId === exerciseId && result.sets?.length);
  const personalRecord = (personId, exerciseId) => personalRecords.find((record) => record.participantId === personId && record.exerciseId === exerciseId);
  const progress = sharedSessionProgress(accepted, exercises, results);
  const [readyBusy, setReadyBusy] = useState(false);
  const busy = pendingSaves > 0 || skipBusy || readyBusy;
  const mine = accepted.find(person => person.userId === userId);
  const everyoneReady = !session.readyRequired || (accepted.length > 0 && accepted.every(person => person.ready));

  function resultLabel(result) {
    const status = sharedExerciseStatus(result);
    const count = result?.sets?.length ?? 0;
    const label = `${count} ${count === 1 ? "entry" : "entries"} logged`;
    if (status === "partial") return `${label} · remainder skipped`;
    if (status === "skipped") return "Skipped";
    if (status === "pending") return "Not logged yet";
    return label;
  }

  async function toggleSkip(exercise, skipped) {
    if (busy) return;
    setSkipBusy(true);
    try {
      await setExerciseSkipped(session.id, activeParticipantId, exercise.id, skipped);
    } finally {
      setSkipBusy(false);
    }
  }

  async function sendNote(event) {
    event.preventDefault();
    const didSend = await addSessionNote(session.id, noteDraft);
    if (didSend) setNoteDraft("");
  }

  function addExercise() {
    if (!exerciseToAdd) return;
    updateSessionExercises(session.id, [...session.exerciseIds, Number(exerciseToAdd)]);
    setExerciseToAdd("");
  }

  function removeExercise(exerciseId) {
    if (exercises.length === 1) {
      window.alert("A session needs at least one exercise.");
      return;
    }
    updateSessionExercises(session.id, session.exerciseIds.filter((id) => id !== exerciseId));
  }

  function hasNewPersonalRecord(exercise, sets, record) {
    if (!record) return false;
    if (exercise.tracking === "cardio") {
      return sets.some((set) => Number(set.duration) > record.longestDuration || Number(set.distance) > record.longestDistance);
    }
    return sets.some((set) => {
      const weight = Number(set.weight) || 0;
      const reps = Number(set.reps) || 0;
      return weight > record.highestWeight || reps > record.mostReps || weight * (1 + reps / 30) > record.estimatedOneRepMax;
    });
  }

  return (
    <main className="session-page">
      <button onClick={() => setCurrentScreen("friends")}>Back to Friends</button>
      <h2>{session.title}</h2>
      <p>{isFinished ? "This session is complete and saved to everyone’s history." : "Log your own sets and see everyone’s saved sets as they come in."}</p>
      {!isFinished && <p className="session-live-status"><span aria-hidden="true" />Live updates on{lastUpdated ? ` · updated ${new Date(lastUpdated).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}</p>}

      <section className="card session-progress-card">
        <div className="session-progress-heading"><h3>Session progress</h3><strong>{progress.resolved}/{progress.total}</strong></div>
        <div className="progress-track" aria-label={`${progress.resolved} of ${progress.total} exercises logged or skipped`}><span style={{ width: `${progress.total ? (progress.resolved / progress.total) * 100 : 0}%` }} /></div>
        <div className="session-member-progress">
          {accepted.map((participant) => {
            const statuses = exercises.map((exercise) => sharedExerciseStatus(resultFor(participant.userId, exercise.id)));
            const ready = statuses.length > 0 && !statuses.includes("pending");
            const logged = statuses.filter((status) => status === "logged" || status === "partial").length;
            const skipped = statuses.filter((status) => status === "skipped" || status === "partial").length;
            return <div key={participant.userId}><span>{ready ? "✓" : "○"}</span><div>{participant.name || participant.email}<small>{logged} logged · {skipped} with skips</small></div><strong className={`session-ready-status ${ready ? "ready" : ""}`}>{ready ? "Entries complete" : "In progress"}</strong></div>;
          })}
        </div>
      </section>

      {!isFinished && <section className="card session-notes">
        <div className="session-notes-heading"><h3>Session Notes</h3><span>{sessionNotes.length}</span></div>
        <div className="session-note-list" aria-live="polite">
          {sessionNotes.length ? sessionNotes.map((note) => <article key={note.id} className="session-note"><strong>{note.authorName || "Gym member"}</strong><p>{note.message}</p></article>) : <p className="form-help">Leave a note about setup, weights, or the next exercise.</p>}
        </div>
        <form className="session-note-form" onSubmit={sendNote}>
          <input value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} maxLength="300" placeholder="Write a note for everyone…" aria-label="Session note" />
          <button className="save-button" type="submit" disabled={!noteDraft.trim()}>Send</button>
        </form>
      </section>}

      {!isFinished && canEditExercises && <section className="card session-exercise-controls">
        <h3>Session exercises</h3>
        <p>Add an exercise for everyone, or remove one before finishing the session.</p>
        <div className="inline-form">
          <select value={exerciseToAdd} onChange={(event) => setExerciseToAdd(event.target.value)} aria-label="Exercise to add">
            <option value="">Choose an exercise</option>
            {exerciseDatabase.filter((exercise) => !session.exerciseIds.includes(exercise.id)).map((exercise) => <option key={exercise.id} value={exercise.id}>{exercise.name}</option>)}
          </select>
          <button onClick={addExercise} disabled={!exerciseToAdd}>Add Exercise</button>
        </div>
      </section>}

      {!isFinished && <label className="session-person">
        <input type="checkbox" checked={onePhone} disabled={busy} onChange={(event) => { setParticipantId(userId); setOnePhone(event.target.checked); }} /> Share this phone
      </label>}
      {!isFinished && onePhone && <div className="participant-tabs" role="group" aria-label="Person logging on this phone">
        {accepted.map((participant) => <button key={participant.userId} disabled={busy} aria-pressed={participant.userId === activeParticipantId} className={participant.userId === activeParticipantId ? "active" : ""} onClick={() => setParticipantId(participant.userId)}>{participant.name || participant.email}</button>)}
      </div>}
      {!isFinished && activePerson && <p className="session-person">Recording for <strong>{activePerson.name || activePerson.email}</strong></p>}
      <nav className="shared-exercise-shortcuts" aria-label="Jump to an exercise">
        {exercises.map((exercise) => <button key={exercise.id} onClick={() => selectExercise(exercise.id)}>{exercise.name}</button>)}
      </nav>

      {exercises.map((exercise) => {
        const cardio = exercise.tracking === "cardio";
        const previous = (activeParticipantId === userId ? ownHistory.get(exercise.name) : null)
          ?? previousResult(activeParticipantId, exercise.id)?.sets ?? [];
        const record = personalRecord(activeParticipantId, exercise.id);
        const result = resultFor(activeParticipantId, exercise.id);
        const savedSets = result?.sets ?? [];
        const skipped = result?.skipped === true;
        const partners = accepted.filter((participant) => participant.userId !== activeParticipantId);
        const foldKey = JSON.stringify(["gymTrackerExerciseDone", userId, session.id, activeParticipantId, exercise.id]);
        const details = <>
          {!isFinished && canEditExercises && <button className="remove-session-exercise" disabled={busy} onClick={() => removeExercise(exercise.id)}>Remove Exercise</button>}
          {!isFinished && session.readyRequired && activePerson && <div className="shared-skip-controls">
            {skipped && <p>{resultLabel(result)}. You can come back to this exercise.</p>}
            <button type="button" disabled={busy} onClick={() => toggleSkip(exercise, !skipped)}>
              {skipped ? "Resume exercise" : savedSets.length ? "Skip remaining sets" : "Skip exercise"}
            </button>
          </div>}
          {!isFinished && activePerson && !skipped && <SharedSetLogger
            key={activeParticipantId}
            userId={userId} sessionId={session.id} participantId={activeParticipantId} exercise={exercise}
            savedSets={savedSets} previousSets={previous} onSave={saveSessionResult} disabled={skipBusy}
            onSavingChange={(change) => setPendingSaves((count) => count + change)}
          />}
          {!isFinished && record && <details className="session-personal-record">
            <summary>Personal records</summary>
            {cardio
              ? <p>{record.longestDuration} min · {record.longestDistance} km</p>
              : <p>{record.highestWeight} kg · {record.mostReps} reps · Estimated 1RM: {Math.round(record.estimatedOneRepMax)} kg</p>}
          </details>}
          {hasNewPersonalRecord(exercise, savedSets, record) && <p className="session-record-highlight">🏆 This entry beats a previous personal record.</p>}
          {partners.map((partner) => {
            const partnerResult = resultFor(partner.userId, exercise.id);
            const partnerSets = partnerResult?.sets ?? [];
            return <div key={partner.userId} className="shared-partner-results">
              <strong>{partner.name || partner.email} today</strong>
              {(!partnerSets.length || partnerResult?.skipped) && <span>{resultLabel(partnerResult)}</span>}
              {partnerSets.length > 0 && <ol>{partnerSets.map((set, i) => <li key={i}>{formatSharedSet(set, cardio)}</li>)}</ol>}
            </div>;
          })}
        </>;
        return <section className="card session-exercise" key={exercise.id} id={`session-exercise-${exercise.id}`}
          onFocusCapture={() => { if (!isFinished && readSharedWorkoutRoute(window.location.hash)?.exerciseId !== exercise.id) setSharedWorkoutRoute(session.id, exercise.id); }}>
          <div className="exercise-session-heading">
            <div className="session-exercise-identity">
              {exerciseImages[exercise.id] && <img className="session-machine-thumbnail" src={exerciseImages[exercise.id]} alt="" />}
              <div><h3>{exercise.name}</h3><p>Machine {exercise.machine ?? "N/A"}</p></div>
            </div>
          </div>
          {!isFinished && activePerson && !skipped
            ? <SharedExerciseFold key={foldKey} storageKey={foldKey} name={exercise.name} disabled={busy}>{details}</SharedExerciseFold>
            : details}
        </section>;
      })}

      {!isFinished && session.readyRequired && <section className="card"><h3>Workout status</h3>
        {accepted.map(person => <p key={person.id}>{person.name || person.email} · {person.ready ? "Done" : "Still training"}</p>)}
        {mine && <button disabled={busy} onClick={async () => {
          setReadyBusy(true);
          try { await setMyReady(session.id, !mine.ready); } finally { setReadyBusy(false); }
        }}>{mine.ready ? "Undo done" : "Done for me"}</button>}
      </section>}
      {!isFinished && showSummary && <section className="card session-summary">
        <h3>Session Summary</h3>
        <p>Only logged entries go into workout history.</p>
        {accepted.map((participant) => <section key={participant.userId}>
          <h4>{participant.name || participant.email}</h4>
          <ul>{exercises.map((exercise) => <li key={exercise.id}>
            {exercise.name}: {resultLabel(resultFor(participant.userId, exercise.id))}
          </li>)}</ul>
        </section>)}
      </section>}
      {!isFinished && <button
        className="finish-workout-button finish-session-button"
        onClick={() => {
          if (!progress.canFinish || !everyoneReady || busy) return;
          const hasDraft = accepted.some((person) => exercises.some((exercise) =>
            !resultFor(person.userId, exercise.id)?.skipped &&
            readSetDraft(window.localStorage, setDraftKey(userId, session.id, person.userId, exercise.id))
          ));
          if (hasDraft) {
            window.alert("Log or discard unfinished sets on this phone before finishing.");
            return;
          }
          if (!showSummary) {
            setShowSummary(true);
            return;
          }
          finishSession(session);
        }}
        disabled={!progress.canFinish || !everyoneReady || busy}
      >
        {showSummary ? "Finish Session & Save History" : "Review Session Summary"}
      </button>}
      {!isFinished && !progress.canFinish && <p className="form-help">
        {progress.total > 0 && progress.resolved === progress.total
          ? "Log at least one set before finishing."
          : "Log or skip each exercise for everyone who joined before finishing."}
      </p>}
    </main>
  );
}

export default WorkoutSession;
