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

commit;
