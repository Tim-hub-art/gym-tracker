-- Apply after supabase-shared-session-skips.sql.
begin;
-- Old sessions and sessions started by cached clients keep the legacy protocol.
alter table public.workout_sessions add column ready_required boolean not null default false;
-- One operator-only rollout switch. Taking a shared lock here lets a rollback
-- stop new v2 sessions without changing sessions already in progress.
create table public.shared_workout_rollout (
  singleton boolean primary key check (singleton),
  enable_ready_sessions boolean not null
);
alter table public.shared_workout_rollout enable row level security;
revoke all on public.shared_workout_rollout from public, anon, authenticated;
insert into public.shared_workout_rollout values (true,true);

create function public.start_workout_session_v2(session_title text, session_exercise_ids jsonb, invited_friend_ids uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare sid uuid; enabled boolean;
begin
  select enable_ready_sessions into strict enabled from public.shared_workout_rollout where singleton for share;
  sid := public.start_workout_session(session_title,session_exercise_ids,invited_friend_ids);
  if enabled then update public.workout_sessions set ready_required=true where id=sid; end if;
  return sid;
end;
$$;
revoke all on function public.start_workout_session_v2(text,jsonb,uuid[]) from public,anon;
grant execute on function public.start_workout_session_v2(text,jsonb,uuid[]) to authenticated;

alter table public.workout_session_participants add column if not exists ready boolean not null default false;

-- Membership writes go through the existing invitation and leave RPCs.
revoke insert, update, delete on public.workout_session_participants from public, authenticated, anon;

create or replace function public.set_workout_session_ready(target_session_id uuid, next_ready boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.workout_sessions where id = target_session_id and completed_at is null for update;
  if not found then raise exception 'This workout is not open.'; end if;
  update public.workout_session_participants set ready = next_ready
  where session_id = target_session_id and user_id = auth.uid() and status = 'accepted';
  if not found then raise exception 'Join this workout first.'; end if;
end;
$$;
revoke all on function public.set_workout_session_ready(uuid,boolean) from public, anon;
grant execute on function public.set_workout_session_ready(uuid,boolean) to authenticated;

-- Serialize membership and set writes with the finish RPC's session row lock.
create or replace function public.guard_shared_member_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare closed timestamptz;
begin
  select completed_at into closed from public.workout_sessions where id = new.session_id for update;
  if closed is not null and new.status <> 'left' then raise exception 'This workout is closed.'; end if;
  new.ready := false;
  return new;
end;
$$;
create trigger guard_shared_member_change before insert or update of status on public.workout_session_participants
for each row execute function public.guard_shared_member_change();

create or replace function public.guard_shared_result_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if (old.session_id, old.participant_id, old.exercise_id) is distinct from
       (new.session_id, new.participant_id, new.exercise_id) then raise exception 'Cannot move a workout entry.'; end if;
  end if;
  perform 1 from public.workout_sessions where id = new.session_id and completed_at is null for update;
  if not found then raise exception 'This workout is closed.'; end if;
  update public.workout_session_participants set ready = false
    where session_id = new.session_id and user_id = new.participant_id and ready;
  return new;
end;
$$;
create trigger guard_shared_result_change before insert or update on public.workout_session_results
for each row execute function public.guard_shared_result_change();

create or replace function public.clear_ready_after_plan_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.completed_at is not null then raise exception 'This workout is closed.'; end if;
  update public.workout_session_participants set ready = false where session_id = new.id and ready;
  return new;
end;
$$;
create trigger clear_ready_after_plan_change before update of exercise_ids on public.workout_sessions
for each row when (old.exercise_ids is distinct from new.exercise_ids)
execute function public.clear_ready_after_plan_change();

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

  if target_session.ready_required and exists (select 1 from public.workout_session_participants
    where session_id = target_session_id and status = 'accepted' and not ready) then
    raise exception 'Everyone who joined must mark themselves done first.';
  end if;

  if exists (
    select 1 from public.workout_session_participants participant
    cross join lateral jsonb_array_elements_text(target_session.exercise_ids) exercise(exercise_id)
    left join public.workout_session_results result
      on result.session_id = target_session_id
      and result.participant_id = participant.user_id
      and result.exercise_id = exercise.exercise_id::integer
    where participant.session_id = target_session_id and participant.status = 'accepted'
      and (result.id is null or (jsonb_array_length(result.sets) = 0 and not (target_session.ready_required and result.skipped)))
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
