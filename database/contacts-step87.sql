-- ============================================================
-- Contacts database - Step 87: the tiles a new person starts with, and
-- books others can look at (ML563 and ML566)
--
--  1. Home screen: the owners of the app choose which tiles somebody new
--     starts with (app_owners.start_tiles). Everyone already using the app
--     keeps every tile they have: anyone who has never arranged theirs is
--     marked here, once, as having been here before this.
--  2. Books: whoever added a book can let everyone who signs in look at it
--     (books.everyone). They only look: they cannot change it, and they are
--     never sent the notes, the price, who it was bought or borrowed from or
--     lent to, or the links.
--     EVERY BOOK ALREADY THERE STAYS AS PRIVATE AS IT IS until whoever added
--     it switches this on.
--
-- No new table, so the backup scripts are unchanged. Safe to run more than
-- once. Run steps 56 and 61 first (they have been).
-- ============================================================


-- ---------- 1. The tiles a new person starts with ----------
-- The marking is only done the first time, when the column is not there yet:
-- done again later it would give new people every tile.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'app_owners' and column_name = 'start_tiles') then
    alter table app_owners add column start_tiles jsonb;
    update profiles set home_tiles = '{"tiles": []}'::jsonb where home_tiles is null;
  end if;
end $$;
comment on column app_owners.start_tiles is
  'The tiles a new person starts with, a list of screen names. Empty: the app''s own choice.';

create or replace function set_start_tiles(tiles jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_app_owner() then
    raise exception 'Only an owner of the app can choose these';
  end if;
  if tiles is null or jsonb_typeof(tiles) <> 'array' or jsonb_array_length(tiles) not between 1 and 60
     or exists (select 1 from jsonb_array_elements(tiles) e
                where jsonb_typeof(e) <> 'string' or length(e #>> '{}') > 30) then
    raise exception 'That is not a list of tiles';
  end if;
  update app_owners set start_tiles = set_start_tiles.tiles where user_id is not null;
end $$;

revoke all on function set_start_tiles(jsonb) from public, anon;
grant execute on function set_start_tiles(jsonb) to authenticated;


-- ---------- 2. Books everyone can look at ----------
alter table books add column if not exists everyone boolean not null default false;
comment on column books.everyone is
  'Everyone who signs in can look at this book, through open_books(). Off unless whoever added it says so.';

-- The cover: the first photo that is there.
create or replace function book_cover(photos jsonb)
returns text language sql immutable set search_path = public as $$
  select e.v ->> 'path'
    from jsonb_array_elements(case when jsonb_typeof(photos) = 'array' then photos else '[]'::jsonb end)
         with ordinality as e(v, n)
   where e.v ->> 'path' is not null
   order by e.n limit 1;
$$;

-- Other people's books that are open to everyone and not already shared with
-- you, with only what is all right to show. The table's own rules are
-- unchanged: this is the only way to see them.
create or replace function open_books()
returns jsonb language sql security definer stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'created_by', created_by, 'title', title,
      'author', author, 'series', series, 'series_no', series_no, 'format', format, 'status', status,
      'finished_on', finished_on, 'stars', stars, 'cover', book_cover(photos)) order by title, id), '[]'::jsonb)
    from books
   where auth.uid() is not null and everyone
     and created_by <> auth.uid() and not (auth.uid() = any(shared_with));
$$;

revoke all on function open_books() from public, anon;
grant execute on function open_books() to authenticated;

-- A photo can be seen by whoever can see the book it is on; on a book open to
-- everyone, only its cover.
create or replace function book_file_seen_by_me(p text)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (
    select 1 from books b
    where b.photos @> jsonb_build_array(jsonb_build_object('path', p))
      and (b.created_by = auth.uid() or auth.uid() = any(b.shared_with)
           or (auth.uid() is not null and b.everyone and book_cover(b.photos) = p)));
$$;


-- ---------- Check it took ----------
-- You should see 3 lines, each with a tick in "ok".
select 'the owners can choose the starting tiles' as what,
       case when exists (select 1 from information_schema.columns where table_schema = 'public'
                          and table_name = 'app_owners' and column_name = 'start_tiles')
             and has_function_privilege('authenticated', 'set_start_tiles(jsonb)', 'EXECUTE')
             and not has_function_privilege('anon', 'set_start_tiles(jsonb)', 'EXECUTE')
            then '✓' else '✗' end as "ok"
union all
select 'books can be opened to everyone',
       case when exists (select 1 from information_schema.columns where table_schema = 'public'
                          and table_name = 'books' and column_name = 'everyone')
            then '✓' else '✗' end
union all
select 'and looked at only by people signed in',
       case when has_function_privilege('authenticated', 'open_books()', 'EXECUTE')
             and not has_function_privilege('anon', 'open_books()', 'EXECUTE')
            then '✓' else '✗' end;
