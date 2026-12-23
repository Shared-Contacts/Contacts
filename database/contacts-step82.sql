-- ============================================================
-- Contacts database - Step 82: things to do on a trip (ML528)
--
-- Each trip on the Travel tile can have things to do: a visit, a meal, a
-- walk, a show. Each has what it is and, if you like, which day, the time
-- (the local time there), where (picked from Contacts or typed in), a
-- website, whether it is booked, the reference, the cost and notes. One
-- with no day is an idea, to be given a day later. Tick it when it's done.
--
-- One with a time goes in the Calendar, with a reminder, and the database
-- keeps that entry in step, as it does for journeys (step 78) and places
-- to stay (step 81). One without a time stays on the trip. Everyone the
-- trip is shared with sees them all, and can add, change and tick them.
--
-- One new table: trip_plans. Both backup scripts (backup.sql and
-- backup-long-version.sql) and the app's own backup list have it added at
-- the same time.
--
-- Also changed, nothing taken away:
--   * step 52's contact_use_counts, linked_contacts and merge_contacts
--     take the things to do in, so a contact one of them uses can't be
--     deleted by mistake, and blending two contacts moves them across;
--   * step 78's trip_share_calendar shares their Calendar entries as well
--     as the journeys' and the stays'.
--
-- Run step 81 first (it has been). Safe to run more than once.
-- ============================================================


-- ---------- Things to do ----------
-- day is 'YYYY-MM-DD' (null: an idea, no day yet); from_time and to_time are
-- 'HH:MM', the local time there, in the time zone tz. starts_at and ends_at
-- are the same as moments, for the Calendar and its reminder. The name,
-- phone and address are kept here as well as on the contact, so whoever the
-- trip is shared with sees them.
create table if not exists trip_plans (
  id          bigint generated always as identity primary key,
  trip_id     bigint not null references trips on delete cascade,
  created_by  uuid references profiles on delete set null,
  what        text not null,
  day         text,
  from_time   text,
  to_time     text,
  tz          text,
  starts_at   timestamptz,
  ends_at     timestamptz,
  place       text,
  contact_id  bigint references contacts on delete set null,
  phone       text,
  address     text,
  lat         double precision,
  lng         double precision,
  url         text,
  booking     text check (booking in ('booked','tobook','noneed')),
  booking_ref text,
  cost        numeric(12,2),
  currency    text,
  notes       text,
  done        boolean not null default false,
  in_calendar boolean not null default true,
  remind_mins int,
  item_id     bigint references items on delete set null,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

create index if not exists trip_plans_trip_idx    on trip_plans (trip_id, day, from_time);
create index if not exists trip_plans_contact_idx on trip_plans (contact_id) where contact_id is not null;

alter table trip_plans drop constraint if exists trip_plans_sizes;
alter table trip_plans add constraint trip_plans_sizes check (
      char_length(trim(what)) between 1 and 200
  and (tz          is null or char_length(tz)          <= 64)
  and (place       is null or char_length(place)       <= 200)
  and (phone       is null or char_length(phone)       <= 60)
  and (address     is null or char_length(address)     <= 500)
  and (url         is null or (char_length(url) <= 2000 and url ~* '^https?://'))
  and (booking_ref is null or char_length(booking_ref) <= 100)
  and (currency    is null or char_length(currency)    <= 3)
  and (notes       is null or char_length(notes)       <= 4000)
  and (remind_mins is null or remind_mins between 0 and 20160));
-- A time needs a day, and a finishing time needs a starting one.
alter table trip_plans drop constraint if exists trip_plans_times;
alter table trip_plans add constraint trip_plans_times check (
      (day       is null or day       ~ '^\d{4}-\d\d-\d\d$')
  and (from_time is null or (from_time ~ '^\d\d:\d\d$' and day is not null))
  and (to_time   is null or (to_time   ~ '^\d\d:\d\d$' and from_time is not null)));

comment on table trip_plans is
  'Things to do on a trip (ML528), with a day or as an idea with none yet, ticked when done.';


-- ---------- Who may see them ----------
-- They follow their trip (step 78's may_see_trip): anyone who can see the
-- trip can add one, change it, tick it and remove it.
alter table trip_plans enable row level security;

drop policy if exists "read trip plans"   on trip_plans;
drop policy if exists "add trip plans"    on trip_plans;
drop policy if exists "edit trip plans"   on trip_plans;
drop policy if exists "remove trip plans" on trip_plans;

create policy "read trip plans"   on trip_plans for select to authenticated
  using (may_see_trip(trip_id));
create policy "add trip plans"    on trip_plans for insert to authenticated
  with check (created_by = auth.uid() and may_see_trip(trip_id));
create policy "edit trip plans"   on trip_plans for update to authenticated
  using (may_see_trip(trip_id)) with check (may_see_trip(trip_id));
create policy "remove trip plans" on trip_plans for delete to authenticated
  using (may_see_trip(trip_id));

-- The app never writes which Calendar entry one has (item_id), nor moves it
-- to another trip: only the database does.
revoke all on trip_plans from anon, authenticated;
grant select, delete on trip_plans to authenticated;
grant insert (trip_id, created_by, what, day, from_time, to_time, tz, starts_at, ends_at, place,
              contact_id, phone, address, lat, lng, url, booking, booking_ref, cost, currency,
              notes, done, in_calendar, remind_mins)
  on trip_plans to authenticated;
grant update (what, day, from_time, to_time, tz, starts_at, ends_at, place,
              contact_id, phone, address, lat, lng, url, booking, booking_ref, cost, currency,
              notes, done, in_calendar, remind_mins)
  on trip_plans to authenticated;


-- ---------- Each one with a time in the Calendar ----------
-- In the name of whoever owns the trip, like a journey's. It goes in when it
-- has a day and a time and hasn't finished yet, and stays in step after
-- that. No time, no day, or In the Calendar switched off, and its entry
-- goes. Ticked as done before its reminder, there is no reminder.
create or replace function trip_plan_calendar()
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
  rem := case when new.remind_mins is null then null
              else new.starts_at - make_interval(mins => new.remind_mins) end;
  if new.done and rem > now() then
    rem := null;
  end if;

  if new.item_id is not null then
    -- Unticked after its reminder was due: no late reminder.
    update items set title = ttl, notes = nts, starts_at = new.starts_at,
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

drop trigger if exists trip_plan_calendar on trip_plans;
create trigger trip_plan_calendar
  before insert or update of what, day, from_time, to_time, starts_at, ends_at, place, phone, address,
                             url, booking, booking_ref, notes, done, in_calendar, remind_mins
  on trip_plans for each row execute function trip_plan_calendar();

-- One deleted, or its whole trip, or taken out of the Calendar: its Calendar
-- entry goes. The same as a journey's (step 78's trip_leg_gone).
drop trigger if exists trip_plan_gone on trip_plans;
create trigger trip_plan_gone after delete or update on trip_plans
  for each row execute function trip_leg_gone();

-- A trip shared, or no longer: the Calendar entries of its journeys, its
-- stays and its things to do follow. Step 81's, with the last added.
create or replace function trip_share_calendar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into item_shares (item_id, user_id, can_edit)
      select x.item_id, new.user_id, false from (
        select l.item_id from trip_legs l  where l.trip_id = new.trip_id and l.item_id is not null
        union
        select s.item_id from trip_stays s where s.trip_id = new.trip_id and s.item_id is not null
        union
        select p.item_id from trip_plans p where p.trip_id = new.trip_id and p.item_id is not null) x
    on conflict do nothing;
    return new;
  end if;
  delete from item_shares
   where user_id = old.user_id
     and item_id in (select l.item_id from trip_legs l  where l.trip_id = old.trip_id and l.item_id is not null
                     union
                     select s.item_id from trip_stays s where s.trip_id = old.trip_id and s.item_id is not null
                     union
                     select p.item_id from trip_plans p where p.trip_id = old.trip_id and p.item_id is not null);
  return old;
end $$;

revoke all on function trip_plan_calendar()  from public, anon, authenticated;
revoke all on function trip_share_calendar() from public, anon, authenticated;


-- ---------- A contact with something to do is in use ----------
-- Step 81's copies of step 52's three functions, each with the things to do
-- added (marked "step 82").
create or replace function contact_use_counts(cid bigint)
returns jsonb language sql security definer stable set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'diary',    nullif((select count(*) from items where contact_id = cid), 0),
    'payees',   nullif((select count(*) from payees where contact_id = cid), 0),
    'me',       nullif((select count(*) from profiles
                         where my_contact_id = cid or partner_contact_id = cid), 0),
    'stuff',    nullif((select count(*) from stuff
                         where details->>'bought_from_id' = cid::text
                            or details->>'insurer_id' = cid::text), 0),
    'services', nullif((select count(*) from stuff_service where where_contact = cid), 0),
    'log',      nullif((select count(*) from log_days d
                         where jsonb_typeof(d.buys) = 'object'
                           and exists (select 1 from jsonb_each(d.buys) b
                             where jsonb_typeof(b.value) = 'object'
                               and b.value->>'from_id' = cid::text)), 0),
    'stays',    nullif((select count(*) from trip_stays where contact_id = cid), 0),   -- step 81
    'plans',    nullif((select count(*) from trip_plans where contact_id = cid), 0),   -- step 82
    'links',    nullif((select count(*) from relationships
                         where from_contact = cid or to_contact = cid), 0)));
$$;

create or replace function linked_contacts()
returns setof bigint language sql security definer stable set search_path = public as $$
  select distinct u.id from (
    select contact_id as id from items where contact_id is not null
    union select contact_id from payees where contact_id is not null
    union select my_contact_id from profiles where my_contact_id is not null
    union select partner_contact_id from profiles where partner_contact_id is not null
    union select where_contact from stuff_service where where_contact is not null
    union select (details->>'bought_from_id')::bigint from stuff
            where details->>'bought_from_id' ~ '^\d+$'
    union select (details->>'insurer_id')::bigint from stuff
            where details->>'insurer_id' ~ '^\d+$'
    union select (b.value->>'from_id')::bigint from log_days d,
            jsonb_each(case when jsonb_typeof(d.buys) = 'object' then d.buys else '{}' end) b
            where jsonb_typeof(b.value) = 'object' and b.value->>'from_id' ~ '^\d+$'
    union select contact_id from trip_stays where contact_id is not null   -- step 81
    union select contact_id from trip_plans where contact_id is not null   -- step 82
  ) u
  join contacts c on c.id = u.id
  where c.created_by = auth.uid() or shared_to_me(c.id);
$$;

create or replace function merge_contacts(keep bigint, gone bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if keep is null or gone is null or keep = gone then
    raise exception 'Choose two different contacts';
  end if;
  if not mine(gone) then
    raise exception 'Only the person who added % can blend it away', gone;
  end if;
  if not (mine(keep) or shared_to_me_editable(keep)) then
    raise exception 'You cannot change the contact you are keeping';
  end if;

  update items          set contact_id = keep         where contact_id = gone;
  update payees         set contact_id = keep         where contact_id = gone;
  update profiles       set my_contact_id = keep      where my_contact_id = gone;
  update profiles       set partner_contact_id = keep where partner_contact_id = gone;
  update stuff_service  set where_contact = keep      where where_contact = gone;
  update trip_stays     set contact_id = keep         where contact_id = gone;   -- step 81
  update trip_plans     set contact_id = keep         where contact_id = gone;   -- step 82
  update stuff set details = jsonb_set(details, '{bought_from_id}', to_jsonb(keep))
    where details->>'bought_from_id' = gone::text;
  update stuff set details = jsonb_set(details, '{insurer_id}', to_jsonb(keep))
    where details->>'insurer_id' = gone::text;
  update log_days d set buys = (
      select jsonb_object_agg(b.key,
        case when jsonb_typeof(b.value) = 'object' and b.value->>'from_id' = gone::text
             then jsonb_set(b.value, '{from_id}', to_jsonb(keep)) else b.value end)
      from jsonb_each(d.buys) b)
    where jsonb_typeof(d.buys) = 'object'
      and exists (select 1 from jsonb_each(d.buys) b
                  where jsonb_typeof(b.value) = 'object' and b.value->>'from_id' = gone::text);
  update contact_offers set source_id = keep where source_id = gone;

  -- Connections: moved across, unless it would link "keep" to itself or
  -- the same connection is there already.
  delete from relationships r
    where (r.from_contact = gone and (r.to_contact = keep or exists (
             select 1 from relationships x where x.from_contact = keep
               and x.to_contact = r.to_contact and x.kind = r.kind)))
       or (r.to_contact = gone and (r.from_contact = keep or exists (
             select 1 from relationships x where x.to_contact = keep
               and x.from_contact = r.from_contact and x.kind = r.kind)));
  update relationships set from_contact = keep where from_contact = gone;
  update relationships set to_contact   = keep where to_contact   = gone;

  -- Groups, favourites and sharing: each person keeps theirs.
  insert into contact_groups (contact_id, group_id, user_id)
    select keep, group_id, user_id from contact_groups where contact_id = gone
    on conflict do nothing;
  insert into contact_favourites (contact_id, user_id)
    select keep, user_id from contact_favourites where contact_id = gone
    on conflict do nothing;
  insert into contact_shares (contact_id, user_id, can_edit)
    select keep, user_id, can_edit from contact_shares where contact_id = gone
    on conflict do nothing;

  perform set_config('app.blending_contact', gone::text, true);
  delete from contacts where id = gone;
  perform set_config('app.blending_contact', '', true);
end; $$;

revoke all on function contact_use_counts(bigint)    from public, anon, authenticated;
revoke all on function linked_contacts()             from public, anon;
revoke all on function merge_contacts(bigint,bigint) from public, anon;
grant execute on function linked_contacts()             to authenticated;
grant execute on function merge_contacts(bigint,bigint) to authenticated;


-- ---------- Check it took ----------
-- You should see 3 lines, each with a tick in "ok".
select 'things to do on a trip' as what,
       case when (select relrowsecurity from pg_class
                   where relname = 'trip_plans' and relnamespace = 'public'::regnamespace)
            then '✓' else '✗' end as "ok"
union all
select 'each one with a time in the Calendar',
       case when exists (select 1 from pg_trigger where tgname = 'trip_plan_calendar')
             and exists (select 1 from pg_trigger where tgname = 'trip_plan_gone')
             and exists (select 1 from pg_proc where proname = 'trip_share_calendar' and prosrc like '%trip_plans%')
            then '✓' else '✗' end
union all
select 'a contact with something to do counts as in use',
       case when exists (select 1 from pg_proc where proname = 'contact_use_counts' and prosrc like '%trip_plans%')
             and exists (select 1 from pg_proc where proname = 'linked_contacts'    and prosrc like '%trip_plans%')
             and exists (select 1 from pg_proc where proname = 'merge_contacts'     and prosrc like '%trip_plans%')
            then '✓' else '✗' end;
