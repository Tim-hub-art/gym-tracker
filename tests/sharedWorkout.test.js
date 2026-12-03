import { test } from "node:test";
import assert from "node:assert/strict";
import {
  nextLoggedSets, previousSetsByExercise, readSetDraft, readSharedWorkoutRoute,
  setDraftKey, sharedWorkoutUrl, writeSetDraft,
} from "../src/lib/sharedWorkout.js";

const sessionId = "11111111-2222-4333-8444-555555555555";

test("session and exercise survive a reload URL and can be cleared", () => {
  const url = sharedWorkoutUrl("https://example.test/workout?view=1", sessionId, 42);
  assert.deepEqual(readSharedWorkoutRoute(url.hash), { sessionId, exerciseId: 42 });
  assert.equal(url.pathname, "/workout");
  assert.equal(url.search, "?view=1");
  assert.equal(sharedWorkoutUrl(url.href, null).hash, "");
  assert.equal(readSharedWorkoutRoute("#shared-session=not-a-session"), null);
});

test("last time accepts solo and shared history, excludes the current session", () => {
  const previous = previousSetsByExercise([
    { exercise_name: "Leg Press", sets: [{ reps: 15 }], shared_session_id: sessionId },
    { exercise_name: "Leg Press", sets: [{ reps: 8 }], shared_session_id: null },
    { exercise_name: "Leg Press", sets: [{ reps: 10 }], shared_session_id: "older" },
    { exercise_name: "Row", sets: [{ reps: 7 }], shared_session_id: "older" },
  ], sessionId);
  assert.equal(previous.get("Leg Press")[0].reps, 8);
  assert.equal(previous.get("Row")[0].reps, 7);
});

test("drafts are isolated by account, session, participant and exercise", () => {
  const data = new Map();
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
  const draft = { index: 0, values: { weight: "105", reps: "" } };
  const key = setDraftKey("tim", sessionId, "tim", 42);
  writeSetDraft(storage, key, draft);
  assert.deepEqual(readSetDraft(storage, key), draft);
  for (const other of [
    setDraftKey("gerard", sessionId, "tim", 42),
    setDraftKey("tim", "different", "tim", 42),
    setDraftKey("tim", sessionId, "gerard", 42),
    setDraftKey("tim", sessionId, "tim", 43),
  ]) assert.equal(readSetDraft(storage, other), null);
  writeSetDraft(storage, key, null);
  assert.equal(readSetDraft(storage, key), null);
  storage.setItem(key, "invalid JSON");
  assert.equal(readSetDraft(storage, key), null);
});

test("append and edit one strength set without changing the others", () => {
  const first = { weight: "100", reps: "10" };
  const second = { weight: "105", reps: "8" };
  const saved = [first];
  assert.deepEqual(nextLoggedSets(saved, 1, second, false), [first, second]);
  assert.deepEqual(nextLoggedSets(saved, 0, second, false), [second]);
  assert.deepEqual(saved, [first]);
  assert.equal(nextLoggedSets(saved, 2, second, false), null);
  assert.equal(nextLoggedSets(saved, 1, { weight: "105", reps: "" }, false), null);
  assert.equal(nextLoggedSets(saved, 1, { weight: "105", reps: "3.5" }, false), null);
});

test("cardio requires positive duration and accepts optional distance", () => {
  const activity = { duration: "12.5", distance: "" };
  assert.deepEqual(nextLoggedSets([], 0, activity, true), [activity]);
  assert.equal(nextLoggedSets([], 0, { duration: "0", distance: "2" }, true), null);
  assert.equal(nextLoggedSets([], 0, { duration: "12", distance: "-2" }, true), null);
});

test("skip states keep existing sets and resolve only the relevant person's slot", async () => {
  const { sharedExerciseStatus, sharedSessionProgress } = await import("../src/lib/sharedWorkout.js");
  const people = [{ userId: "tim" }, { userId: "gerard" }];
  const exercises = [{ id: 1 }, { id: 15 }];
  const rows = [
    { participantId: "tim", exerciseId: 1, sets: [{ reps: 10 }], skipped: true },
    { participantId: "tim", exerciseId: 15, sets: [], skipped: true },
    { participantId: "gerard", exerciseId: 1, sets: [{ reps: 12 }] },
    { participantId: "gerard", exerciseId: 15, sets: [], skipped: false },
  ];
  assert.equal(sharedExerciseStatus(rows[0]), "partial");
  assert.equal(sharedExerciseStatus(rows[1]), "skipped");
  assert.equal(sharedExerciseStatus(rows[3]), "pending");
  assert.deepEqual(sharedSessionProgress(people, exercises, rows), { total: 4, resolved: 3, logged: 2, canFinish: false });
  rows[3].skipped = true;
  assert.equal(sharedSessionProgress(people, exercises, rows).canFinish, true);
  assert.equal(sharedSessionProgress(people, exercises, rows.map((row) => ({ ...row, sets: [], skipped: true }))).canFinish, false);
});
