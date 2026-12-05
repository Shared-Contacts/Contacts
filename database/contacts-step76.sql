-- ============================================================
-- Contacts database - Step 76: your own tick lists (ML484)
--
-- The Lists tile. Make as many lists as you like (things to pack when
-- travelling, people to see in NZ), each a set of tick boxes. A list is
-- yours; tick the people who may use it too, and they can add lines and
-- tick them off, the same as a shared shopping list. Only you can rename
-- it, share it or delete it.
--
-- Three new tables: checklists, checklist_items and checklist_shares.
-- Both backup scripts (backup.sql and backup-long-version.sql) and the
-- app's own backup list have them added at the same time.
--
-- Nothing else is changed. Safe to run more than once.
-- ============================================================


-- ---------- A list belongs to someone ----------
create table if not exists checklists (
  id         bigint generated always as identity primary key,
  owner_id   uuid not null references profiles on delete cascade,
  name       text not null default 'List',
  created_at timestamptz default now()
);

create table if not exists checklist_shares (
  list_id    bigint not null references checklists on delete cascade,
  user_id    uuid   not null references profiles on delete cascade,
  created_at timestamptz default now(),
  primary key (list_id, user_id)
);

-- ---------- The lines on it ----------
create table if not exists checklist_items (
  id         bigint generated always as identity primary key,
  list_id    bigint not null references checklists on delete cascade,
  created_by uuid references profiles on delete set null,
  text       text not null,
  done       boolean not null default false,
  done_at    timestamptz,
  sort_order int not null default 100,
  created_at timestamptz default now()
);

create index if not exists checklist_items_list_idx on checklist_items (list_id, sort_order);


-- ---------- Who may see a list ----------
create or replace function may_see_checklist(lid bigint)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from checklists where id = lid and owner_id = auth.uid())
      or exists (select 1 from checklist_shares where list_id = lid and user_id = auth.uid());
$$;

revoke all on function may_see_checklist(bigint) from public, anon;
grant execute on function may_see_checklist(bigint) to authenticated;

alter table checklists       enable row level security;
alter table checklist_shares enable row level security;
alter table checklist_items  enable row level security;

drop policy if exists "see checklists"    on checklists;
drop policy if exists "add checklists"    on checklists;
drop policy if exists "edit checklists"   on checklists;
drop policy if exists "remove checklists" on checklists;

create policy "see checklists"    on checklists for select to authenticated
  using (owner_id = auth.uid() or may_see_checklist(id));
create policy "add checklists"    on checklists for insert to authenticated
  with check (owner_id = auth.uid());
create policy "edit checklists"   on checklists for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "remove checklists" on checklists for delete to authenticated
  using (owner_id = auth.uid());

drop policy if exists "see checklist shares"    on checklist_shares;
drop policy if exists "manage checklist shares" on checklist_shares;

create policy "see checklist shares" on checklist_shares for select to authenticated
  using (user_id = auth.uid()
      or exists (select 1 from checklists l where l.id = list_id and l.owner_id = auth.uid()));
create policy "manage checklist shares" on checklist_shares for all to authenticated
  using (exists (select 1 from checklists l where l.id = list_id and l.owner_id = auth.uid()))
  with check (exists (select 1 from checklists l where l.id = list_id and l.owner_id = auth.uid()));

-- Lines follow their list: anyone who can see it can add, tick, change and remove.
drop policy if exists "read checklist items"   on checklist_items;
drop policy if exists "add checklist items"    on checklist_items;
drop policy if exists "edit checklist items"   on checklist_items;
drop policy if exists "remove checklist items" on checklist_items;

create policy "read checklist items"   on checklist_items for select to authenticated
  using (may_see_checklist(list_id));
create policy "add checklist items"    on checklist_items for insert to authenticated
  with check (created_by = auth.uid() and may_see_checklist(list_id));
create policy "edit checklist items"   on checklist_items for update to authenticated
  using (may_see_checklist(list_id)) with check (may_see_checklist(list_id));
create policy "remove checklist items" on checklist_items for delete to authenticated
  using (may_see_checklist(list_id));

grant select, insert, update, delete on checklists, checklist_shares, checklist_items to authenticated;


-- ---------- Check it took ----------
-- You should see 3 lines, each with a tick in "ok".
select t.what, case when c.relrowsecurity then '✓' else '✗' end as "ok"
  from (values ('your lists', 'checklists'),
               ('the lines on them', 'checklist_items'),
               ('who each list is shared with', 'checklist_shares')) as t(what, tbl)
  join pg_class c on c.relname = t.tbl and c.relnamespace = 'public'::regnamespace
 order by t.tbl;
