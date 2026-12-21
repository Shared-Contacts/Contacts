-- ============================================================
-- Contacts database - Step 81: somewhere to stay on a trip (ML527)
--
-- Each trip on the Travel tile can have places to stay: a hotel, motel,
-- B&B, apartment, campsite, friends, a boat or anywhere else. A stay has
-- where it is (picked from Contacts or typed in), when you check in and
-- out (the local time there), the room, the booking reference, the cost
-- and whether it is paid, and notes. Afterwards each person who can see
-- the trip gives it their own stars and a few words, and says whether
-- they would go back.
--
-- Each stay coming up goes in the Calendar as one entry across the whole
-- stay, with a reminder, and the database keeps it in step, as it does
-- for journeys (step 78). Everyone the trip is shared with sees it too.
--
-- Two new tables: trip_stays and trip_stay_reviews. Both backup scripts
-- (backup.sql and backup-long-version.sql) and the app's own backup list
-- have them added at the same time.
--
-- Also changed, nothing taken away:
--   * step 52's contact_use_counts, linked_contacts and merge_contacts
--     take stays in, so a hotel in Contacts with a stay can't be deleted
--     by mistake, and blending two contacts moves its stays across;
--   * step 78's trip_share_calendar shares the stays' Calendar entries
--     as well as the journeys'.
--
-- Run steps 78, 79 and 80 first (they have been). Safe to run more than
-- once.
-- ============================================================


-- ---------- Somewhere to stay ----------
-- Times are kept as on the booking, the local time there (in_local and
-- out_local, 'YYYY-MM-DDTHH:MM', in the time zone tz), and once more as the
-- moment itself (starts_at and ends_at), for the Calendar and its reminder.
-- The name, phone and address are kept on the stay as well as on the
-- contact, so whoever the trip is shared with sees them.
create table if not exists trip_stays (
  id          bigint generated always as identity primary key,
  trip_id     bigint not null references trips on delete cascade,
  created_by  uuid references profiles on delete set null,
  kind        text not null default 'hotel'
              check (kind in ('hotel','motel','bnb','apartment','campsite','friends','boat','other')),
  place       text not null default '',
  contact_id  bigint references contacts on delete set null,
  phone       text,
  address     text,
  lat         double precision,
  lng         double precision,
  tz          text,
  in_local    text,
  out_local   text,
  starts_at   timestamptz,
  ends_at     timestamptz,
  room        text,
  booking_ref text,
  cost        numeric(12,2),
  currency    text,
  paid        boolean,
  notes       text,
  in_calendar boolean not null default true,
  remind_mins int,
  item_id     bigint references items on delete set null,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

create index if not exists trip_stays_trip_idx    on trip_stays (trip_id, starts_at);
create index if not exists trip_stays_contact_idx on trip_stays (contact_id) where contact_id is not null;

alter table trip_stays drop constraint if exists trip_stays_sizes;
alter table trip_stays add constraint trip_stays_sizes check (
      char_length(place) <= 200
  and (phone       is null or char_length(phone)       <= 60)
  and (address     is null or char_length(address)     <= 500)
  and (tz          is null or char_length(tz)          <= 64)
  and (room        is null or char_length(room)        <= 60)
  and (booking_ref is null or char_length(booking_ref) <= 100)
  and (currency    is null or char_length(currency)    <= 3)
  and (notes       is null or char_length(notes)       <= 4000)
  and (remind_mins is null or remind_mins between 0 and 20160));
alter table trip_stays drop constraint if exists trip_stays_times;
alter table trip_stays add constraint trip_stays_times check (
      (in_local  is null or in_local  ~ '^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$')
  and (out_local is null or out_local ~ '^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$'));

comment on table trip_stays is
  'Somewhere to stay on a trip (ML527): a hotel, motel, B&B and so on, with its dates, room and cost.';


-- ---------- Everyone's own review ----------
-- One each a stay: stars, a few words, and whether you would go back.
create table if not exists trip_stay_reviews (
  id          bigint generated always as identity primary key,
  stay_id     bigint not null references trip_stays on delete cascade,
  user_id     uuid not null default auth.uid() references profiles on delete cascade,
  stars       smallint check (stars between 1 and 5),
  words       text check (words is null or char_length(words) <= 4000),
  again       text check (again in ('yes','maybe','no')),
  updated_at  timestamptz not null default now(),
  unique (stay_id, user_id)
);

comment on table trip_stay_reviews is
  'One review each a stay, by the people who can see its trip. Each changes only their own.';

-- A review stays on its stay and with whoever wrote it.
create or replace function trip_stay_review_keep()
returns trigger language plpgsql set search_path = public as $$
begin
  new.stay_id    := old.stay_id;
  new.user_id    := old.user_id;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trip_stay_review_keep on trip_stay_reviews;
create trigger trip_stay_review_keep before update on trip_stay_reviews
  for each row execute function trip_stay_review_keep();


-- ---------- Who may see them ----------
-- A stay follows its trip (step 78's may_see_trip): anyone who can see the
-- trip can add a stay, change it and remove it.
create or replace function may_see_stay(sid bigint)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from trip_stays s where s.id = sid and may_see_trip(s.trip_id));
$$;

revoke all on function may_see_stay(bigint) from public, anon;
grant execute on function may_see_stay(bigint) to authenticated;

alter table trip_stays        enable row level security;
alter table trip_stay_reviews enable row level security;

drop policy if exists "read trip stays"   on trip_stays;
drop policy if exists "add trip stays"    on trip_stays;
drop policy if exists "edit trip stays"   on trip_stays;
drop policy if exists "remove trip stays" on trip_stays;

create policy "read trip stays"   on trip_stays for select to authenticated
  using (may_see_trip(trip_id));
create policy "add trip stays"    on trip_stays for insert to authenticated
  with check (created_by = auth.uid() and may_see_trip(trip_id));
create policy "edit trip stays"   on trip_stays for update to authenticated
  using (may_see_trip(trip_id)) with check (may_see_trip(trip_id));
create policy "remove trip stays" on trip_stays for delete to authenticated
  using (may_see_trip(trip_id));

-- Everyone who can see the trip reads every review; each writes only their own.
drop policy if exists "read stay reviews"   on trip_stay_reviews;
drop policy if exists "add stay reviews"    on trip_stay_reviews;
drop policy if exists "edit stay reviews"   on trip_stay_reviews;
drop policy if exists "remove stay reviews" on trip_stay_reviews;

create policy "read stay reviews"   on trip_stay_reviews for select to authenticated
  using (may_see_stay(stay_id));
create policy "add stay reviews"    on trip_stay_reviews for insert to authenticated
  with check (user_id = auth.uid() and may_see_stay(stay_id));
create policy "edit stay reviews"   on trip_stay_reviews for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and may_see_stay(stay_id));
create policy "remove stay reviews" on trip_stay_reviews for delete to authenticated
  using (user_id = auth.uid());

-- The app never writes which Calendar entry a stay has (item_id), nor moves
-- a stay to another trip: only the database does.
revoke all on trip_stays from anon, authenticated;
grant select, delete on trip_stays to authenticated;
grant insert (trip_id, created_by, kind, place, contact_id, phone, address, lat, lng, tz,
              in_local, out_local, starts_at, ends_at, room, booking_ref, cost, currency, paid,
              notes, in_calendar, remind_mins)
  on trip_stays to authenticated;
grant update (kind, place, contact_id, phone, address, lat, lng, tz,
              in_local, out_local, starts_at, ends_at, room, booking_ref, cost, currency, paid,
              notes, in_calendar, remind_mins)
  on trip_stays to authenticated;
revoke all on trip_stay_reviews from anon;
grant select, insert, update, delete on trip_stay_reviews to authenticated;


-- ---------- Each stay coming up in the Calendar ----------
-- One entry from check-in to check-out, in the name of whoever owns the
-- trip, like a journey's. A stay with a date goes in when it is written
-- down, if it hasn't finished yet, and stays in step with it after that.
-- No date, or In the Calendar switched off, and its entry goes.
create or replace function trip_stay_calendar()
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

drop trigger if exists trip_stay_calendar on trip_stays;
create trigger trip_stay_calendar
  before insert or update of kind, place, phone, address, in_local, out_local, starts_at, ends_at,
                             room, booking_ref, notes, in_calendar, remind_mins
  on trip_stays for each row execute function trip_stay_calendar();

-- A stay deleted, or its whole trip, or taken out of the Calendar: its
-- Calendar entry goes. The same as a journey's (step 78's trip_leg_gone).
drop trigger if exists trip_stay_gone on trip_stays;
create trigger trip_stay_gone after delete or update on trip_stays
  for each row execute function trip_leg_gone();

-- A trip shared, or no longer: the Calendar entries of its journeys and
-- its stays follow. Step 78's, with the stays added.
create or replace function trip_share_calendar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into item_shares (item_id, user_id, can_edit)
      select x.item_id, new.user_id, false from (
        select l.item_id from trip_legs l  where l.trip_id = new.trip_id and l.item_id is not null
        union
        select s.item_id from trip_stays s where s.trip_id = new.trip_id and s.item_id is not null) x
    on conflict do nothing;
    return new;
  end if;
  delete from item_shares
   where user_id = old.user_id
     and item_id in (select l.item_id from trip_legs l  where l.trip_id = old.trip_id and l.item_id is not null
                     union
                     select s.item_id from trip_stays s where s.trip_id = old.trip_id and s.item_id is not null);
  return old;
end $$;

revoke all on function trip_stay_calendar()    from public, anon, authenticated;
revoke all on function trip_share_calendar()   from public, anon, authenticated;
revoke all on function trip_stay_review_keep() from public, anon, authenticated;


-- ---------- A hotel in Contacts with a stay is in use ----------
-- Step 52's three functions, each with the stays added (marked "step 81").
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
-- You should see 4 lines, each with a tick in "ok".
select t.what, case when c.relrowsecurity then '✓' else '✗' end as "ok"
  from (values ('somewhere to stay on a trip', 'trip_stays'),
               ('everyone''s own review of it', 'trip_stay_reviews')) as t(what, tbl)
  join pg_class c on c.relname = t.tbl and c.relnamespace = 'public'::regnamespace
union all
select 'each stay coming up in the Calendar',
       case when exists (select 1 from pg_trigger where tgname = 'trip_stay_calendar')
             and exists (select 1 from pg_trigger where tgname = 'trip_stay_gone')
             and exists (select 1 from pg_proc where proname = 'trip_share_calendar' and prosrc like '%trip_stays%')
            then '✓' else '✗' end
union all
select 'a hotel in Contacts with a stay counts as in use',
       case when exists (select 1 from pg_proc where proname = 'contact_use_counts' and prosrc like '%trip_stays%')
             and exists (select 1 from pg_proc where proname = 'linked_contacts'    and prosrc like '%trip_stays%')
             and exists (select 1 from pg_proc where proname = 'merge_contacts'     and prosrc like '%trip_stays%')
            then '✓' else '✗' end;
