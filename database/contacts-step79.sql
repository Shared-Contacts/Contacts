-- ============================================================
-- Contacts database - Step 79: seats, and who is travelling (ML502)
--
-- Each journey on the Travel tile gets three more boxes: the seat
-- number(s), how many people are travelling, and who they are. They show
-- on the journey and in its Calendar entry.
--
-- Three new columns on trip_legs (seats, people and who) that the app may
-- fill in, and the Calendar entry's notes list them. The Calendar part is
-- step 78's, with those two lines added. No new tables, so the backup
-- scripts need no change: each table is backed up whole, new columns too.
--
-- Run contacts-step78.sql first. Nothing else is changed. Safe to run
-- more than once.
-- ============================================================


-- ---------- The three new boxes ----------
alter table trip_legs add column if not exists seats  text;
alter table trip_legs add column if not exists people int;
alter table trip_legs add column if not exists who    text;

alter table trip_legs drop constraint if exists trip_legs_seats_len;
alter table trip_legs add constraint trip_legs_seats_len check (seats is null or char_length(seats) <= 200);
alter table trip_legs drop constraint if exists trip_legs_people_range;
alter table trip_legs add constraint trip_legs_people_range check (people is null or people between 1 and 99);
alter table trip_legs drop constraint if exists trip_legs_who_len;
alter table trip_legs add constraint trip_legs_who_len check (who is null or char_length(who) <= 500);

comment on column trip_legs.seats  is 'The seat number(s), as typed: 32A, 32B.';
comment on column trip_legs.people is 'How many people are travelling on this journey.';
comment on column trip_legs.who    is 'Who is travelling, as typed, with a comma between names.';

-- The app may fill them in (step 78 lets it write only the columns it names).
grant insert (seats, people, who), update (seats, people, who) on trip_legs to authenticated;


-- ---------- In the Calendar entry too ----------
-- Step 78's, with the seats and who is travelling added to the notes, and
-- a change to either keeping the entry in step.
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
           case when trim(coalesce(new.seats, '')) <> '' then 'Seats ' || trim(new.seats) end,
           case when new.people is not null then
                  'Travelling: ' || new.people || case when new.people = 1 then ' person' else ' people' end
                  || case when trim(coalesce(new.who, '')) <> '' then ' (' || trim(new.who) || ')' else '' end
                when trim(coalesce(new.who, '')) <> '' then 'Travelling: ' || trim(new.who) end,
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
                             service, booking_ref, notes, in_calendar, remind_mins, seats, people, who
  on trip_legs for each row execute function trip_leg_calendar();

revoke all on function trip_leg_calendar() from public, anon, authenticated;


-- ---------- Check it took ----------
-- You should see 3 lines, each with a tick in "ok".
select 'seats, people and who on each journey' as what,
       case when (select count(*) from information_schema.columns
                   where table_schema = 'public' and table_name = 'trip_legs'
                     and column_name in ('seats', 'people', 'who')) = 3
            then '✓' else '✗' end as "ok"
union all
select 'the app may fill them in',
       case when has_column_privilege('authenticated', 'trip_legs', 'seats',  'INSERT')
             and has_column_privilege('authenticated', 'trip_legs', 'people', 'UPDATE')
             and has_column_privilege('authenticated', 'trip_legs', 'who',    'UPDATE')
            then '✓' else '✗' end
union all
select 'and they go in the Calendar entry',
       case when exists (select 1 from pg_proc where proname = 'trip_leg_calendar' and prosrc like '%new.seats%')
             and exists (select 1 from pg_trigger t
                          where t.tgname = 'trip_leg_calendar'
                            and (select attnum from pg_attribute
                                  where attrelid = 'trip_legs'::regclass and attname = 'seats') = any (t.tgattr::int2[]))
            then '✓' else '✗' end;
