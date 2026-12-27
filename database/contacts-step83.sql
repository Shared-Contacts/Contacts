-- ============================================================
-- Contacts database - Step 83: exercise (ML525)
--
-- The Exercise tile keeps walks, rides and anything else you do, in one
-- place. They come in two ways: added by hand, or from the file Strava
-- gives you when you ask it for a copy of your own account. Each one from
-- Strava keeps Strava's number for it, so bringing in a newer file adds
-- what is new and never the same one twice.
--
-- They are yours alone. The one exception is your Daily Log: somebody you
-- share it with sees what you did on each day there, unless you have
-- hidden Activity or Exercise from them (Settings, Daily Log, Share my
-- log). They can look, but never change it.
--
-- One new table: exercise. Both backup scripts (backup.sql and
-- backup-long-version.sql) and the app's own backup list have it added at
-- the same time. Nothing else is changed or taken away.
--
-- Run step 82 first (it has been). Safe to run more than once.
-- ============================================================


-- ---------- What you did ----------
-- day is 'YYYY-MM-DD' and start_time 'HH:MM', the local day and time where
-- you were, so a walk before breakfast in New Zealand is on that morning
-- and not on the day before. tz is the time zone they are in, and starts_at
-- the same as a moment (both only for one from Strava). kind is what it
-- was, in Strava's words: Walk, Ride, Swim. Distances and climbs are in
-- metres and times in seconds, as Strava gives them.
create table if not exists exercise (
  id          bigint generated always as identity primary key,
  owner_id    uuid not null default auth.uid() references profiles on delete cascade,
  source      text not null default 'hand' check (source in ('hand','strava')),
  strava_id   bigint,
  kind        text not null,
  name        text,
  day         text not null,
  start_time  text,
  tz          text,
  starts_at   timestamptz,
  distance_m  double precision,
  moving_s    int,
  elapsed_s   int,
  climb_m     double precision,
  notes       text,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now(),
  constraint exercise_strava_once unique (owner_id, strava_id)
);

create index if not exists exercise_day_idx on exercise (owner_id, day);

alter table exercise drop constraint if exists exercise_sizes;
alter table exercise add constraint exercise_sizes check (
      char_length(trim(kind)) between 1 and 60
  and (name       is null or char_length(name)  <= 200)
  and (tz         is null or char_length(tz)    <= 64)
  and (notes      is null or char_length(notes) <= 4000)
  and day ~ '^\d{4}-\d\d-\d\d$'
  and (start_time is null or start_time ~ '^\d\d:\d\d$')
  and (distance_m is null or distance_m between 0 and 10000000)
  and (moving_s   is null or moving_s   between 0 and 31536000)
  and (elapsed_s  is null or elapsed_s  between 0 and 31536000)
  and (climb_m    is null or climb_m    between 0 and 100000)
  and (source = 'strava') = (strava_id is not null));

comment on table exercise is
  'Walks, rides and other exercise (ML525): added by hand, or from the file Strava gives you of your own account.';

create or replace function exercise_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists exercise_touch on exercise;
create trigger exercise_touch before update on exercise
  for each row execute function exercise_touch();


-- ---------- Who may see it ----------
-- "Has the owner shared their Daily Log with me, and not hidden this?"
-- Step 39's log_shares says who; hidden is the list of what they are not
-- shown. Hiding Activity hides this as well.
create or replace function exercise_in_shared_log(whose uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from log_shares s
     where s.owner_id = whose
       and s.viewer_id = auth.uid()
       and not (s.hidden ? 'exercise' or s.hidden ? 'activity'));
$$;

alter table exercise enable row level security;

drop policy if exists "my exercise"               on exercise;
drop policy if exists "exercise in a shared log"  on exercise;

create policy "my exercise" on exercise for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "exercise in a shared log" on exercise for select to authenticated
  using (exercise_in_shared_log(owner_id));

revoke all on exercise from anon, authenticated;
grant select, insert, update, delete on exercise to authenticated;

revoke all on function exercise_in_shared_log(uuid) from public, anon;
revoke all on function exercise_touch()             from public, anon, authenticated;
grant execute on function exercise_in_shared_log(uuid) to authenticated;


-- ---------- Check it took ----------
-- You should see 3 lines, each with a tick in "ok".
select 'exercise has its place' as what,
       case when (select relrowsecurity from pg_class
                   where relname = 'exercise' and relnamespace = 'public'::regnamespace)
            then '✓' else '✗' end as "ok"
union all
select 'the same one from Strava can''t be added twice',
       case when exists (select 1 from pg_constraint where conname = 'exercise_strava_once')
            then '✓' else '✗' end
union all
select 'yours alone, except in a Daily Log you share',
       case when (select count(*) from pg_policies where schemaname = 'public' and tablename = 'exercise') = 2
             and exists (select 1 from pg_proc where proname = 'exercise_in_shared_log')
            then '✓' else '✗' end;
