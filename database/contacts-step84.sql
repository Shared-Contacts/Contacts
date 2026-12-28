-- ============================================================
-- Contacts database - Step 84: Travel ticks and names, Backgammon counts
-- (ML542, ML544, ML547)
--
-- Travel
--   * Completed: each journey and each place to stay can be ticked once it
--     is over, as things to do already can. Ticking one also completes its
--     Calendar entry, so it stops showing as overdue, and completing the
--     Calendar entry ticks it on the trip.
--   * Who a trip is for: a trip can say who is going. Their first names go
--     at the end of each Calendar entry's title, so the notification says
--     them too. A journey with its own names under Who is travelling uses
--     those instead.
--
-- Backgammon with someone
--   * Each side's doubles rolled and counters hit are counted as you play.
--     A game already under way when this is run is not counted, as its
--     first moves were not.
--
-- New columns only (trips.who, trip_legs.done, trip_stays.done), no new
-- table, so the backup scripts need nothing new. The three Calendar
-- functions are those of steps 79, 81 and 82 with the lines above added.
--
-- Run steps 78 to 83 first (they have been). Safe to run more than once.
-- ============================================================


-- ---------- The new columns ----------
alter table trips      add column if not exists who  jsonb   not null default '[]';
alter table trip_legs  add column if not exists done boolean not null default false;
alter table trip_stays add column if not exists done boolean not null default false;

alter table trips drop constraint if exists trips_who_list;
alter table trips add constraint trips_who_list
  check (jsonb_typeof(who) = 'array' and jsonb_array_length(who) <= 30 and char_length(who::text) <= 4000);

comment on column trips.who is
  'Who the trip is for: a list of {id, name}, the contact and the name as it was when added.';

-- The app may tick them (steps 78 and 81 let it write only the columns they name).
grant insert (done), update (done) on trip_legs  to authenticated;
grant insert (done), update (done) on trip_stays to authenticated;


-- ---------- The names, for a Calendar entry's title ----------
-- ' · Sam and Alex', or nothing when nobody is named: the journey's own
-- names if it has any, otherwise the trip's. First names only.
create or replace function trip_who_said(tid bigint, leg_who text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  l text[];
begin
  if trim(coalesce(leg_who, '')) <> '' then
    select array_agg(split_part(trim(x), ' ', 1) order by n) into l
      from unnest(string_to_array(leg_who, ',')) with ordinality as t(x, n)
     where trim(x) <> '';
  else
    select array_agg(split_part(trim(x->>'name'), ' ', 1) order by n) into l
      from trips, jsonb_array_elements(trips.who) with ordinality as t(x, n)
     where trips.id = tid and trim(coalesce(x->>'name', '')) <> '';
  end if;
  if coalesce(array_length(l, 1), 0) = 0 then
    return '';
  end if;
  if array_length(l, 1) = 1 then
    return ' · ' || l[1];
  end if;
  return ' · ' || array_to_string(l[1:array_length(l, 1) - 1], ', ') || ' and ' || l[array_length(l, 1)];
end $$;


-- ---------- Journeys ----------
create or replace function trip_leg_calendar()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  owner uuid;
  ttl   text;
  nts   text;
  rem   timestamptz;
  iid   bigint;
  was   boolean := false;     -- ticked before this change
begin
  if tg_op = 'INSERT' then
    new.item_id := null;
  else
    new.item_id := old.item_id;
    new.trip_id := old.trip_id;
    was := old.done;
  end if;
  new.updated_at := now();
  if new.item_id is not null and not exists (select 1 from items where id = new.item_id) then
    new.item_id := null;
  end if;
  -- Ticking it, or unticking it, never puts back an entry that isn't there.
  if tg_op = 'UPDATE' and new.item_id is null and new.done is distinct from old.done then
    return new;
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
           case when trim(coalesce(new.seats, '')) <> '' then 'Seats ' || trim(new.seats) end,
           case when new.people is not null then
                  'Travelling: ' || new.people || case when new.people = 1 then ' person' else ' people' end
                  || case when trim(coalesce(new.who, '')) <> '' then ' (' || trim(new.who) || ')' else '' end
                when trim(coalesce(new.who, '')) <> '' then 'Travelling: ' || trim(new.who) end,
           case when trim(coalesce(new.booking_ref, '')) <> '' then 'Booking reference ' || trim(new.booking_ref) end,
           nullif(trim(coalesce(new.notes, '')), ''),
           'From the Travel tile: change it there.');
  ttl := ttl || trip_who_said(new.trip_id, new.who);
  rem := case when new.remind_mins is null then null
              else new.starts_at - make_interval(mins => new.remind_mins) end;

  if new.item_id is not null then
    update items set
           done_at = case when new.done then coalesce(done_at, now()) when was then null else done_at end,
           status = case when new.done and coalesce(status, '') not in ('missed', 'cancelled') then 'done'
                         when was and not new.done and status = 'done' then null else status end,
           title = ttl, notes = nts, starts_at = new.starts_at,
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
                             service, booking_ref, notes, in_calendar, remind_mins, seats, people, who, done
  on trip_legs for each row execute function trip_leg_calendar();


-- ---------- Places to stay ----------
create or replace function trip_stay_calendar()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  owner uuid;
  ttl   text;
  nts   text;
  rem   timestamptz;
  iid   bigint;
  was   boolean := false;     -- ticked before this change
begin
  if tg_op = 'INSERT' then
    new.item_id := null;
  else
    new.item_id := old.item_id;
    new.trip_id := old.trip_id;
    was := old.done;
  end if;
  new.updated_at := now();
  if new.item_id is not null and not exists (select 1 from items where id = new.item_id) then
    new.item_id := null;
  end if;
  -- Ticking it, or unticking it, never puts back an entry that isn't there.
  if tg_op = 'UPDATE' and new.item_id is null and new.done is distinct from old.done then
    return new;
  end if;

  -- Not in the Calendar: the entry goes once the stay is saved (below).
  if new.starts_at is null or not new.in_calendar
     or (new.item_id is null and coalesce(new.ends_at, new.starts_at) < now()) then
    new.item_id := null;
    return new;
  end if;

  ttl := case new.kind when 'campsite' then '⛺' when 'boat' then '🛥️' when 'friends' then '🏠' else '🛏️' end
      || case when trim(new.place) <> '' then ' Staying at ' || trim(new.place) else ' Somewhere to stay' end;
  nts := concat_ws(E'\n',
           case when length(new.in_local) > 10 then 'Check in ' || substr(new.in_local, 12, 5) end,
           case when new.out_local is not null then 'Check out '
             || to_char(left(new.out_local, 10)::date, 'Dy FMDD Mon')
             || case when length(new.out_local) > 10 then ', ' || substr(new.out_local, 12, 5) else '' end end,
           case when trim(coalesce(new.room, '')) <> '' then 'Room ' || trim(new.room) end,
           nullif(trim(coalesce(new.address, '')), ''),
           case when trim(coalesce(new.phone, '')) <> '' then 'Phone ' || trim(new.phone) end,
           case when trim(coalesce(new.booking_ref, '')) <> '' then 'Booking reference ' || trim(new.booking_ref) end,
           nullif(trim(coalesce(new.notes, '')), ''),
           'From the Travel tile: change it there.');
  ttl := ttl || trip_who_said(new.trip_id, null);
  rem := case when new.remind_mins is null then null
              else new.starts_at - make_interval(mins => new.remind_mins) end;

  if new.item_id is not null then
    update items set
           done_at = case when new.done then coalesce(done_at, now()) when was then null else done_at end,
           status = case when new.done and coalesce(status, '') not in ('missed', 'cancelled') then 'done'
                         when was and not new.done and status = 'done' then null else status end,
           title = ttl, notes = nts, starts_at = new.starts_at,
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

drop trigger if exists trip_stay_calendar on trip_stays;
create trigger trip_stay_calendar
  before insert or update of kind, place, phone, address, in_local, out_local, starts_at, ends_at,
                             room, booking_ref, notes, in_calendar, remind_mins, done
  on trip_stays for each row execute function trip_stay_calendar();


-- ---------- Things to do ----------
create or replace function trip_plan_calendar()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  owner uuid;
  ttl   text;
  nts   text;
  rem   timestamptz;
  iid   bigint;
  was   boolean := false;     -- ticked before this change
begin
  if tg_op = 'INSERT' then
    new.item_id := null;
  else
    new.item_id := old.item_id;
    new.trip_id := old.trip_id;
    was := old.done;
  end if;
  new.updated_at := now();
  if new.item_id is not null and not exists (select 1 from items where id = new.item_id) then
    new.item_id := null;
  end if;
  -- Ticking it, or unticking it, never puts back an entry that isn't there.
  if tg_op = 'UPDATE' and new.item_id is null and new.done is distinct from old.done then
    return new;
  end if;

  -- Not in the Calendar: the entry goes once this is saved (below).
  if new.day is null or new.from_time is null or new.starts_at is null or not new.in_calendar
     or (new.item_id is null and coalesce(new.ends_at, new.starts_at) < now()) then
    new.item_id := null;
    return new;
  end if;

  ttl := '📍 ' || trim(new.what);
  nts := concat_ws(E'\n',
           nullif(trim(coalesce(new.place, '')), ''),
           nullif(trim(coalesce(new.address, '')), ''),
           case when trim(coalesce(new.phone, '')) <> '' then 'Phone ' || trim(new.phone) end,
           case when new.booking = 'tobook' then 'Still to book' end,
           case when trim(coalesce(new.booking_ref, '')) <> '' then 'Booking reference ' || trim(new.booking_ref) end,
           new.url,
           nullif(trim(coalesce(new.notes, '')), ''),
           'From the Travel tile: change it there.');
  ttl := ttl || trip_who_said(new.trip_id, null);
  rem := case when new.remind_mins is null then null
              else new.starts_at - make_interval(mins => new.remind_mins) end;
  if new.done and rem > now() then
    rem := null;
  end if;

  if new.item_id is not null then
    -- Unticked after its reminder was due: no late reminder.
    update items set
           done_at = case when new.done then coalesce(done_at, now()) when was then null else done_at end,
           status = case when new.done and coalesce(status, '') not in ('missed', 'cancelled') then 'done'
                         when was and not new.done and status = 'done' then null else status end,
           title = ttl, notes = nts, starts_at = new.starts_at,
           ends_at = new.ends_at, all_day = false, remind_mins = new.remind_mins,
           pushed_at = case when remind_at is distinct from rem then null else pushed_at end,
           remind_at = case when remind_at is null and rem <= now() then null else rem end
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


-- ---------- Who a trip is for, changed: its Calendar entries follow ----------
create or replace function trip_who_changed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Saving the notes as they are has each one's Calendar entry written again.
  update trip_legs  set notes = notes where trip_id = new.id and item_id is not null;
  update trip_stays set notes = notes where trip_id = new.id and item_id is not null;
  update trip_plans set notes = notes where trip_id = new.id and item_id is not null;
  return null;
end $$;

drop trigger if exists trip_who_changed on trips;
create trigger trip_who_changed after update of who on trips
  for each row when (old.who is distinct from new.who) execute function trip_who_changed();


-- ---------- Completed in the Calendar: ticked on the trip ----------
-- Only for a change made to the entry itself, not one the trip has just made.
create or replace function trip_item_done()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update trip_legs  set done = (new.done_at is not null) where item_id = new.id and done <> (new.done_at is not null);
  update trip_stays set done = (new.done_at is not null) where item_id = new.id and done <> (new.done_at is not null);
  update trip_plans set done = (new.done_at is not null) where item_id = new.id and done <> (new.done_at is not null);
  return null;
end $$;

drop trigger if exists trip_item_done on items;
create trigger trip_item_done after update of done_at on items
  for each row when (pg_trigger_depth() = 0 and (old.done_at is null) <> (new.done_at is null))
  execute function trip_item_done();

revoke all on function trip_who_said(bigint, text) from public, anon, authenticated;
revoke all on function trip_leg_calendar()  from public, anon, authenticated;
revoke all on function trip_stay_calendar() from public, anon, authenticated;
revoke all on function trip_plan_calendar() from public, anon, authenticated;
revoke all on function trip_who_changed()   from public, anon, authenticated;
revoke all on function trip_item_done()     from public, anon, authenticated;

-- What is ticked already on one side, ticked on the other.
update trip_legs  x set done = true from items i where i.id = x.item_id and i.done_at is not null and not x.done;
update trip_stays x set done = true from items i where i.id = x.item_id and i.done_at is not null and not x.done;
update trip_plans x set done = true from items i where i.id = x.item_id and i.done_at is not null and not x.done;
update trip_plans x set done = true from items i where i.id = x.item_id and i.done_at is null and x.done;


-- ---------- Backgammon: doubles rolled and counters hit ----------
-- Kept in the board as stats: {"dbl": [seat 0's, seat 1's], "hit": [..]}.
-- Counted as each move is saved, whichever function saves it.
create or replace function bg_count()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  l    jsonb := new.board->'last';
  st   jsonb := old.board->'stats';
  seat text;
  hits int;
begin
  if coalesce(l->>'k', '') <> 'move' or l is not distinct from old.board->'last' then
    return new;
  end if;
  if st is null then
    if old.turn_no > 1 then
      return new;                -- under way before this was counted
    end if;
    st := '{"dbl": [0, 0], "hit": [0, 0]}'::jsonb;
  end if;
  seat := l->>'seat';
  select count(*) into hits from jsonb_array_elements(coalesce(l->'m', '[]'::jsonb)) x where x->>2 = 'true';
  if l->'d'->>0 = l->'d'->>1 then
    st := jsonb_set(st, array['dbl', seat], to_jsonb((st->'dbl'->>seat::int)::int + 1));
  end if;
  st := jsonb_set(st, array['hit', seat], to_jsonb((st->'hit'->>seat::int)::int + hits));
  new.board := new.board || jsonb_build_object('stats', st);
  return new;
end $$;

drop trigger if exists bg_count on games;
create trigger bg_count before update of board on games
  for each row when (new.kind = 'backgammon') execute function bg_count();

revoke all on function bg_count() from public, anon, authenticated;


-- ---------- Check it took ----------
-- You should see 4 lines, each with a tick in "ok".
select 'journeys and stays can be completed' as what,
       case when has_column_privilege('authenticated', 'trip_legs',  'done', 'UPDATE')
             and has_column_privilege('authenticated', 'trip_stays', 'done', 'UPDATE')
             and exists (select 1 from pg_trigger where tgname = 'trip_item_done')
            then '✓' else '✗' end as "ok"
union all
select 'who a trip is for',
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'trips' and column_name = 'who')
             and exists (select 1 from pg_trigger where tgname = 'trip_who_changed')
            then '✓' else '✗' end
union all
select 'their names on the Calendar and its notifications',
       case when (select count(*) from pg_proc
                   where proname in ('trip_leg_calendar', 'trip_stay_calendar', 'trip_plan_calendar')
                     and prosrc like '%trip_who_said%') = 3
            then '✓' else '✗' end
union all
select 'Backgammon counts doubles and hits',
       case when exists (select 1 from pg_trigger where tgname = 'bg_count') then '✓' else '✗' end;
