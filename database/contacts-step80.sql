-- ============================================================
-- Contacts database - Step 80: tickets and photos on a trip, and your
-- time zones (ML509, ML505)
--
-- Two things:
--
-- 1. Travel: a trip can keep its tickets, boarding passes, bookings and
--    photos (ML509). A new table, trip_files, lists them; the files
--    themselves go in the photos store, under trv/<who added it>/.
--    Everyone who can see a trip can see its files and add more. Whoever
--    added one, or whoever owns the trip, can take it off.
--
-- 2. Time zones: the places on the new Time zones tile (ML505), kept with
--    each person in a new column, profiles.clocks, so they are the same on
--    every phone and computer.
--
-- One new table, so both backup scripts (backup.sql and
-- backup-long-version.sql) and the app's own backup list have trip_files
-- added at the same time.
--
-- Run contacts-step78.sql first. Nothing else is changed. Safe to run
-- more than once.
-- ============================================================


-- ---------- A trip's tickets, documents and photos ----------
create table if not exists trip_files (
  id         bigint generated always as identity primary key,
  trip_id    bigint not null references trips on delete cascade,
  path       text not null unique,
  name       text not null default '',
  kind       text not null default 'photo',
  created_by uuid references profiles on delete set null,
  created_at timestamptz default now()
);

alter table trip_files drop constraint if exists trip_files_kind;
alter table trip_files add constraint trip_files_kind check (kind in ('photo', 'pdf'));
alter table trip_files drop constraint if exists trip_files_name_len;
alter table trip_files add constraint trip_files_name_len check (char_length(name) <= 200);
-- Each file sits in the folder of whoever added it.
alter table trip_files drop constraint if exists trip_files_path_ok;
alter table trip_files add constraint trip_files_path_ok
  check (path like 'trv/' || created_by::text || '/%');

create index if not exists trip_files_trip_idx on trip_files (trip_id, created_at);

comment on table trip_files is 'Tickets, documents and photos kept with a trip (Travel). The files are in the photos store under trv/.';

alter table trip_files enable row level security;

drop policy if exists "see trip files"    on trip_files;
drop policy if exists "add trip files"    on trip_files;
drop policy if exists "remove trip files" on trip_files;

-- They follow their trip: anyone who can see it can see them and add more.
create policy "see trip files"    on trip_files for select to authenticated
  using (may_see_trip(trip_id));
create policy "add trip files"    on trip_files for insert to authenticated
  with check (created_by = auth.uid() and may_see_trip(trip_id)
              and path like 'trv/' || auth.uid()::text || '/%');
create policy "remove trip files" on trip_files for delete to authenticated
  using (created_by = auth.uid()
         or exists (select 1 from trips t where t.id = trip_id and t.owner_id = auth.uid()));

-- Added and taken off, never changed.
revoke all on trip_files from anon, authenticated;
grant select, delete on trip_files to authenticated;
grant insert (trip_id, path, name, kind, created_by) on trip_files to authenticated;


-- ---------- The files themselves, in the photos store ----------
-- Seen by whoever can see the trip; taken out by whoever added them or
-- whoever owns the trip.
create or replace function trip_file_seen_by_me(p text)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from trip_files f where f.path = p and may_see_trip(f.trip_id));
$$;

create or replace function trip_file_trip_is_mine(p text)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from trip_files f join trips t on t.id = f.trip_id
                  where f.path = p and t.owner_id = auth.uid());
$$;

revoke all on function trip_file_seen_by_me(text)   from public, anon;
revoke all on function trip_file_trip_is_mine(text) from public, anon;
grant execute on function trip_file_seen_by_me(text)   to authenticated;
grant execute on function trip_file_trip_is_mine(text) to authenticated;

drop policy if exists "see travel files"    on storage.objects;
drop policy if exists "add travel files"    on storage.objects;
drop policy if exists "remove travel files" on storage.objects;

create policy "see travel files" on storage.objects
  for select to authenticated
  using (bucket_id = 'photos' and name like 'trv/%'
         and (name like 'trv/' || auth.uid()::text || '/%'
              or trip_file_seen_by_me(name)));

create policy "add travel files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'photos'
              and name like 'trv/' || auth.uid()::text || '/%');

create policy "remove travel files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'photos' and name like 'trv/%'
         and (name like 'trv/' || auth.uid()::text || '/%'
              or trip_file_trip_is_mine(name)));


-- ---------- Your time zones ----------
-- A list of places: [{"name": "Auckland", "lat": -36.85, "lng": 174.76,
-- "tz": "Pacific/Auckland"}, ...], in the order they were added.
alter table profiles add column if not exists clocks jsonb;
alter table profiles drop constraint if exists profiles_clocks_ok;
alter table profiles add constraint profiles_clocks_ok
  check (clocks is null or (jsonb_typeof(clocks) = 'array'
                            and jsonb_array_length(clocks) <= 24
                            and length(clocks::text) <= 8000));
comment on column profiles.clocks is 'The places on your Time zones tile, in order: name, lat, lng and tz for each.';


-- ---------- Check it took ----------
-- You should see 4 lines, each with a tick in "ok".
select 'tickets, documents and photos on a trip' as what,
       case when exists (select 1 from pg_class
                          where relname = 'trip_files' and relnamespace = 'public'::regnamespace
                            and relrowsecurity)
            then '✓' else '✗' end as "ok"
union all
select 'who can see them, add them and take them off',
       case when (select count(*) from pg_policies
                   where schemaname = 'public' and tablename = 'trip_files') = 3
            then '✓' else '✗' end
union all
select 'the files themselves in the photos store',
       case when (select count(*) from pg_policies
                   where schemaname = 'storage' and policyname like '%travel files') = 3
            then '✓' else '✗' end
union all
select 'your places on the Time zones tile',
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'profiles'
                            and column_name = 'clocks')
            then '✓' else '✗' end;
