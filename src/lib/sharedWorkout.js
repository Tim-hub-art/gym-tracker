const sessionKey = "shared-session";
const exerciseKey = "shared-exercise";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function readSharedWorkoutRoute(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const sessionId = params.get(sessionKey);
  const exercise = params.get(exerciseKey);
  if (!sessionId || !uuid.test(sessionId)) return null;
  return { sessionId, exerciseId: exercise && /^\d+$/.test(exercise) ? Number(exercise) : null };
}

export function sharedWorkoutUrl(href, sessionId, exerciseId = null) {
  const url = new URL(href);
  if (sessionId) {
    const params = new URLSearchParams({ [sessionKey]: sessionId });
    if (exerciseId !== null) params.set(exerciseKey, String(exerciseId));
    url.hash = params.toString();
  } else if (readSharedWorkoutRoute(url.hash)) {
    url.hash = "";
  }
  return url;
}

export function setSharedWorkoutRoute(sessionId, exerciseId) {
  window.history.replaceState(window.history.state, "", sharedWorkoutUrl(window.location.href, sessionId, exerciseId));
}

export function previousSetsByExercise(history, sessionId) {
  const previous = new Map();
  for (const row of history) {
    if (row.shared_session_id !== sessionId && row.sets?.length && !previous.has(row.exercise_name)) {
      previous.set(row.exercise_name, row.sets);
    }
  }
  return previous;
}

export function setDraftKey(userId, sessionId, participantId, exerciseId) {
  return ["gymTrackerSharedSetDraft", userId, sessionId, participantId, exerciseId].join(":");
}

export function readSetDraft(storage, key) {
  try {
    const draft = JSON.parse(storage.getItem(key));
    return Number.isInteger(draft?.index) && draft.index >= 0 && draft.values && typeof draft.values === "object"
      ? draft : null;
  } catch {
    return null;
  }
}

export function writeSetDraft(storage, key, draft) {
  try {
    if (draft) storage.setItem(key, JSON.stringify(draft));
    else storage.removeItem(key);
  } catch {
    // Logging still works if browser storage is unavailable or full.
  }
}

export function nextLoggedSets(sets, index, input, cardio) {
  if (!Number.isInteger(index) || index < 0 || index > sets.length) return null;
  const valid = (value, minimum) => value !== "" && value != null && Number.isFinite(Number(value)) && Number(value) >= minimum;
  if (cardio) {
    if (!valid(input.duration, Number.MIN_VALUE) || (input.distance !== "" && input.distance != null && !valid(input.distance, 0))) return null;
  } else if (!valid(input.weight, 0) || !valid(input.reps, 1) || !Number.isInteger(Number(input.reps))) {
    return null;
  }
  const next = [...sets];
  next[index] = cardio
    ? { duration: input.duration, distance: input.distance ?? "" }
    : { weight: input.weight, reps: input.reps };
  return next;
}

export function formatSharedSet(set, cardio) {
  if (!set) return "—";
  return cardio
    ? `${set.duration || 0} min${set.distance !== "" && set.distance != null ? ` · ${set.distance} km` : ""}`
    : `${set.weight} kg × ${set.reps}`;
}

export function sharedExerciseStatus(result) {
  const logged = result?.sets?.length ?? 0;
  if (result?.skipped) return logged ? "partial" : "skipped";
  return logged ? "logged" : "pending";
}

export function sharedSessionProgress(participants, exercises, results) {
  const total = participants.length * exercises.length;
  const cells = new Map(results.map((result) => [`${result.participantId}:${result.exerciseId}`, result]));
  let resolved = 0;
  let logged = 0;
  for (const participant of participants) {
    for (const exercise of exercises) {
      const result = cells.get(`${participant.userId}:${exercise.id}`);
      if (sharedExerciseStatus(result) !== "pending") resolved++;
      logged += result?.sets?.length ?? 0;
    }
  }
  return { total, resolved, logged, canFinish: total > 0 && resolved === total && logged > 0 };
}
