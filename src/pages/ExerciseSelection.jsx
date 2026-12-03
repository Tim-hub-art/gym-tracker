import { exerciseDatabase } from "../data/exerciseDatabase";

function ExerciseSelection({
  selectedMuscleGroup,
  selectedCableAttachment,
  onSelect,
  onBack,
}) {
  const filteredExercises =
    selectedMuscleGroup === "All Workouts"
      ? exerciseDatabase
      : selectedMuscleGroup === "Cable Tower"
        ? exerciseDatabase.filter((exercise) => exercise.attachment === selectedCableAttachment)
      : exerciseDatabase.filter(
          (exercise) => exercise.muscleGroup === selectedMuscleGroup
        );

  return (
    <div>
      <button type="button" onClick={onBack}>{selectedMuscleGroup === "Cable Tower" ? "Back to Attachments" : "Back to Muscle Groups"}</button>
      <h2>{selectedMuscleGroup === "Cable Tower" ? "Cable Tower" : selectedMuscleGroup}</h2>
      {selectedMuscleGroup === "Cable Tower" && <p>Choose an exercise for the selected attachment.</p>}

      {filteredExercises.map((exercise) => (
        <button type="button" key={exercise.id} onClick={() => onSelect(exercise)}>
          {exercise.name}
        </button>
      ))}
    </div>
  );
}

export default ExerciseSelection;
