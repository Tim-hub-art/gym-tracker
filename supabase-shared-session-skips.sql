-- Apply only after the existing shared-session and shared-history SQL.
-- Additive, transactional; no history is rewritten by this migration.
begin;

alter table public.workout_session_results
  add column if not exists skipped boolean not null default false;

-- Toggle only the skip flag. Logging real sets and toggling a skip cannot
-- replace each other's set data. Keep the existing opt-in one-phone permissions.
create or replace function public.set_workout_session_exercise_skipped(
  target_session_id uuid, target_participant_id uuid, target_exercise_id integer, next_skipped boolean
)
returns public.workout_session_results
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target_session public.workout_sessions;
  updated_result public.workout_session_results;
begin
  if not public.is_accepted_workout_session_participant(target_session_id) then
    raise exception 'Only accepted participants can update this session.';
  end if;

  select * into target_session from public.workout_sessions
    where id = target_session_id;
  if target_session.id is null or target_session.completed_at is not null then
    raise exception 'This workout is not open.';
  end if;

  if next_skipped is null or not target_session.exercise_ids @> jsonb_build_array(target_exercise_id) then
    raise exception 'Choose an exercise from this workout.';
  end if;

  if not exists (
    select 1 from public.workout_session_participants
    where session_id = target_session_id and user_id = target_participant_id and status = 'accepted'
  ) then
    raise exception 'The selected person has not joined this workout.';
  end if;

  insert into public.workout_session_results (session_id, participant_id, exercise_id, skipped, updated_at)
  values (target_session_id, target_participant_id, target_exercise_id, next_skipped, now())
  on conflict (session_id, participant_id, exercise_id) do update
    set skipped = excluded.skipped, updated_at = excluded.updated_at
  returning * into updated_result;

  return updated_result;
end;
$$;

revoke execute on function public.set_workout_session_exercise_skipped(uuid, uuid, integer, boolean) from public, anon;
grant execute on function public.set_workout_session_exercise_skipped(uuid, uuid, integer, boolean) to authenticated;

create or replace function public.finish_workout_session(target_session_id uuid, exercise_names jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_session public.workout_sessions;
begin
  select * into target_session from public.workout_sessions where id = target_session_id for update;
  if target_session.id is null then raise exception 'Workout session not found.'; end if;
  if not public.is_accepted_workout_session_participant(target_session_id) then
    raise exception 'Only accepted participants can finish this session.';
  end if;
  if target_session.completed_at is not null then raise exception 'This session has already been finished.'; end if;

  if exists (
    select 1 from public.workout_session_participants participant
    cross join lateral jsonb_array_elements_text(target_session.exercise_ids) exercise(exercise_id)
    left join public.workout_session_results result
      on result.session_id = target_session_id
      and result.participant_id = participant.user_id
      and result.exercise_id = exercise.exercise_id::integer
    where participant.session_id = target_session_id and participant.status = 'accepted'
      and (result.id is null or (jsonb_array_length(result.sets) = 0 and not result.skipped))
  ) then
    raise exception 'Log or skip every exercise for each participant before finishing.';
  end if;

  if exists (
    select 1 from public.workout_session_results result
    where result.session_id = target_session_id
      and target_session.exercise_ids @> jsonb_build_array(result.exercise_id)
      and jsonb_array_length(result.sets) > 0
      and coalesce(btrim(exercise_names ->> result.exercise_id::text), '') = ''
  ) then
    raise exception 'Missing exercise name. Refresh the session and try again.';
  end if;

  insert into public.workout_history (user_id, exercise_name, sets, shared_session_id)
  select result.participant_id, exercise_names ->> result.exercise_id::text, result.sets, target_session_id
    from public.workout_session_results result
    join public.workout_session_participants participant
      on participant.session_id = result.session_id and participant.user_id = result.participant_id
    where result.session_id = target_session_id and participant.status = 'accepted'
      and target_session.exercise_ids @> jsonb_build_array(result.exercise_id)
      and jsonb_array_length(result.sets) > 0;
  if not found then raise exception 'Log at least one set before finishing the workout.'; end if;

  update public.workout_sessions set completed_at = now() where id = target_session_id;
  update public.workout_session_participants set status = 'left'
    where session_id = target_session_id and status in ('pending', 'accepted');
end;
$$;

commit;
