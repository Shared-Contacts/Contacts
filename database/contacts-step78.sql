-- ============================================================
-- Contacts database - Step 78: Travel (ML488)
--
-- The Travel tile. A trip (New Zealand at Christmas, say) is made of
-- journeys: from, to, how (plane, train, boat, car, bike, bus, ferry,
-- walking or anything else), when it leaves and arrives, stops on the way,
-- the flight or train number, the booking reference, the cost and notes.
-- A trip is yours; tick who else may see it and they can add journeys and
-- change them too. Only you can rename it, share it or delete it.
--
-- Each journey coming up goes in the Calendar by itself, with a reminder,
-- so it works with the reminders you already have. The database keeps the
-- Calendar entry in step with the journey: change the journey and the
-- entry changes, delete it and the entry goes. The entry belongs to whoever
-- owns the trip, and everyone the trip is shared with sees it too.
--
-- Three new tables: trips, trip_legs (the journeys) and trip_shares.
-- Both backup scripts (backup.sql and backup-long-version.sql) and the
-- app's own backup list have them added at the same time.
--
-- Nothing else is changed. Safe to run more than once.
-- ============================================================


-- ---------- A trip belongs to someone ----------
create table if not exists trips (
  id         bigint generated always as identity primary key,
  owner_id   uuid not null references profiles on delete cascade,
  name       text not null default 'Trip',
  created_at timestamptz default now()
);

create table if not exists trip_shares (
  trip_id    bigint not null references trips on delete cascade,
  user_id    uuid   not null references profiles on delete cascade,
  created_at timestamptz default now(),
  primary key (trip_id, user_id)
);

-- ---------- The journeys on it ----------
-- Times are kept as on the ticket, the local time at each place (dep_local
-- and arr_local, 'YYYY-MM-DDTHH:MM', in the time zone dep_tz and arr_tz),
-- and once more as the moment itself (starts_at and ends_at), for the
-- Calendar and its reminder.
create table if not exists trip_legs (
  id          bigint generated always as identity primary key,
  trip_id     bigint not null references trips on delete cascade,
  created_by  uuid references profiles on delete set null,
  how         text not null default 'plane'
              check (how in ('plane','train','boat','car','bike','bus','ferry','walk','other')),
  from_place  text not null default '',
  from_lat    double precision,
  from_lng    double precision,
  to_place    text not null default '',
  to_lat      double precision,
  to_lng      double precision,
  stops       jsonb not null default '[]' check (jsonb_typeof(stops) = 'array'),
  dep_local   text,
  dep_tz      text,
  arr_local   text,
  arr_tz      text,
  starts_at   timestamptz,
  ends_at     timestamptz,
  service     text,
  booking_ref text,
  cost        numeric(12,2),
  currency    text,
  notes       text,
  in_calendar boolean not null default true,
  remind_mins int,
  item_id     bigint references items on delete set null,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

create index if not exists trip_legs_trip_idx on trip_legs (trip_id, starts_at);


-- ---------- Who may see a trip ----------
create or replace function may_see_trip(tid bigint)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from trips where id = tid and owner_id = auth.uid())
      or exists (select 1 from trip_shares where trip_id = tid and user_id = auth.uid());
$$;

revoke all on function may_see_trip(bigint) from public, anon;
grant execute on function may_see_trip(bigint) to authenticated;

alter table trips       enable row level security;
alter table trip_shares enable row level security;
alter table trip_legs   enable row level security;

drop policy if exists "see trips"    on trips;
drop policy if exists "add trips"    on trips;
drop policy if exists "edit trips"   on trips;
drop policy if exists "remove trips" on trips;

create policy "see trips"    on trips for select to authenticated
  using (owner_id = auth.uid() or may_see_trip(id));
create policy "add trips"    on trips for insert to authenticated
  with check (owner_id = auth.uid());
create policy "edit trips"   on trips for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "remove trips" on trips for delete to authenticated
  using (owner_id = auth.uid());

drop policy if exists "see trip shares"    on trip_shares;
drop policy if exists "manage trip shares" on trip_shares;

create policy "see trip shares" on trip_shares for select to authenticated
  using (user_id = auth.uid()
      or exists (select 1 from trips t where t.id = trip_id and t.owner_id = auth.uid()));
create policy "manage trip shares" on trip_shares for all to authenticated
  using (exists (select 1 from trips t where t.id = trip_id and t.owner_id = auth.uid()))
  with check (exists (select 1 from trips t where t.id = trip_id and t.owner_id = auth.uid()));

-- Journeys follow their trip: anyone who can see it can add, change and remove.
drop policy if exists "read trip legs"   on trip_legs;
drop policy if exists "add trip legs"    on trip_legs;
drop policy if exists "edit trip legs"   on trip_legs;
drop policy if exists "remove trip legs" on trip_legs;

create policy "read trip legs"   on trip_legs for select to authenticated
  using (may_see_trip(trip_id));
create policy "add trip legs"    on trip_legs for insert to authenticated
  with check (created_by = auth.uid() and may_see_trip(trip_id));
create policy "edit trip legs"   on trip_legs for update to authenticated
  using (may_see_trip(trip_id)) with check (may_see_trip(trip_id));
create policy "remove trip legs" on trip_legs for delete to authenticated
  using (may_see_trip(trip_id));

grant select, insert, update, delete on trips, trip_shares to authenticated;
-- The app never writes which Calendar entry a journey has (item_id), nor
-- moves a journey to another trip: only the database does.
revoke all on trip_legs from anon, authenticated;
grant select, delete on trip_legs to authenticated;
grant insert (trip_id, created_by, how, from_place, from_lat, from_lng, to_place, to_lat, to_lng,
              stops, dep_local, dep_tz, arr_local, arr_tz, starts_at, ends_at, service,
              booking_ref, cost, currency, notes, in_calendar, remind_mins)
  on trip_legs to authenticated;
grant update (how, from_place, from_lat, from_lng, to_place, to_lat, to_lng,
              stops, dep_local, dep_tz, arr_local, arr_tz, starts_at, ends_at, service,
              booking_ref, cost, currency, notes, in_calendar, remind_mins)
  on trip_legs to authenticated;


-- ---------- Each journey coming up in the Calendar ----------
-- A journey with a date goes in the Calendar when it is written down, if it
-- hasn't happened yet, and stays in step with it after that. No date, or In
-- the Calendar switched off, and its entry goes. Deleting an entry in the
-- Calendar is fine: changing the journey afterwards puts it back.
create or replace function trip_leg_calendar()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  owner uuid;
  ttl   text;
  nts   text;
  rem   timestamptz;
  iid   bigint;
begin
  if tg_op = 'INSERT' then
    new.item_id := null;
  else
    new.item_id := old.item_id;
    new.trip_id := old.trip_id;
  end if;
  new.updated_at := now();
  if new.item_id is not null and not exists (select 1 from items where id = new.item_id) then
    new.item_id := null;
  end if;

  -- Not in the Calendar: the entry goes once the journey is saved (below,
  -- trip_leg_gone), as a journey cannot delete its entry while being saved.
  if new.starts_at is null or not new.in_calendar
     or (new.item_id is null and coalesce(new.ends_at, new.starts_at) < now()) then
    new.item_id := null;
    return new;
  end if;

  ttl := case new.how
           when 'plane' then '✈️ Flight' when 'train' then '🚆 Train' when 'boat'  then '🛥️ Boat'
           when 'car'   then '🚗 Drive'  when 'bike'  then '🚲 Cycle' when 'bus'   then '🚌 Bus'
           when 'ferry' then '⛴️ Ferry'  when 'walk'  then '🚶 Walk'  else '🧭 Journey' end
      || case when trim(new.to_place) <> '' then ' to ' || trim(new.to_place) else '' end;
  nts := concat_ws(E'\n',
           case when trim(new.from_place) <> '' then 'From ' || trim(new.from_place) end,
           case when jsonb_array_length(new.stops) > 0 then 'Stopping at ' ||
             (select string_agg(s->>'name', ', ') from jsonb_array_elements(new.stops) s) end,
           nullif(trim(coalesce(new.service, '')), ''),
           case when trim(coalesce(new.booking_ref, '')) <> '' then 'Booking reference ' || trim(new.booking_ref) end,
           nullif(trim(coalesce(new.notes, '')), ''),
           'From the Travel tile: change it there.');
  rem := case when new.remind_mins is null then null
              else new.starts_at - make_interval(mins => new.remind_mins) end;

  if new.item_id is not null then
    update items set title = ttl, notes = nts, starts_at = new.starts_at,
           ends_at = new.ends_at, all_day = false, remind_mins = new.remind_mins,
           pushed_at = case when remind_at is distinct from rem then null else pushed_at end,
           remind_at = rem
     where id = new.item_id;
  else
    select owner_id into owner from trips where id = new.trip_id;
    insert into items (created_by, kind, title, notes, starts_at, ends_at, all_day, remind_mins, remind_at)
    values (owner, 'appointment', ttl, nts, new.starts_at, new.ends_at, false, new.remind_mins, rem)
    returning id into iid;
    new.item_id := iid;
    insert into item_shares (item_id, user_id, can_edit)
      select iid, s.user_id, false from trip_shares s where s.trip_id = new.trip_id and s.user_id <> owner
    on conflict do nothing;
  end if;
  return new;
end $$;

drop trigger if exists trip_leg_calendar on trip_legs;
create trigger trip_leg_calendar
  before insert or update of how, from_place, to_place, stops, dep_local, arr_local, starts_at, ends_at,
                             service, booking_ref, notes, in_calendar, remind_mins
  on trip_legs for each row execute function trip_leg_calendar();

-- A journey deleted, or its whole trip, or taken out of the Calendar: its
-- Calendar entry goes.
create or replace function trip_leg_gone()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.item_id is null then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    if new.item_id is not distinct from old.item_id then
      return null;
    end if;
  end if;
  delete from items where id = old.item_id;
  return null;
end $$;

drop trigger if exists trip_leg_gone on trip_legs;
create trigger trip_leg_gone after delete or update on trip_legs
  for each row execute function trip_leg_gone();

-- A trip shared, or no longer: its Calendar entries follow.
create or replace function trip_share_calendar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into item_shares (item_id, user_id, can_edit)
      select l.item_id, new.user_id, false from trip_legs l
       where l.trip_id = new.trip_id and l.item_id is not null
    on conflict do nothing;
    return new;
  end if;
  delete from item_shares
   where user_id = old.user_id
     and item_id in (select l.item_id from trip_legs l where l.trip_id = old.trip_id and l.item_id is not null);
  return old;
end $$;

drop trigger if exists trip_share_calendar on trip_shares;
create trigger trip_share_calendar after insert or delete on trip_shares
  for each row execute function trip_share_calendar();

revoke all on function trip_leg_calendar()   from public, anon, authenticated;
revoke all on function trip_leg_gone()       from public, anon, authenticated;
revoke all on function trip_share_calendar() from public, anon, authenticated;


-- ---------- Check it took ----------
-- You should see 4 lines, each with a tick in "ok".
select t.what, case when c.relrowsecurity then '✓' else '✗' end as "ok"
  from (values ('your trips', 'trips'),
               ('the journeys on them', 'trip_legs'),
               ('who each trip is shared with', 'trip_shares')) as t(what, tbl)
  join pg_class c on c.relname = t.tbl and c.relnamespace = 'public'::regnamespace
union all
select 'each journey coming up in the Calendar',
       case when exists (select 1 from pg_trigger where tgname = 'trip_leg_calendar')
             and exists (select 1 from pg_trigger where tgname = 'trip_leg_gone')
             and exists (select 1 from pg_trigger where tgname = 'trip_share_calendar')
            then '✓' else '✗' end;
