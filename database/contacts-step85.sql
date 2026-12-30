-- ============================================================
-- Contacts database - Step 85: priorities on the Wishlist, trips others can
-- look at, and Five Crowns (ML550 to ML554)
--
--  1. Wishlist: each idea can be High, Medium or Low. Anyone signed in can
--     set it, as anyone can already move an idea along.
--  2. Travel: whoever made a trip can let everyone who signs in look at it
--     (trips.everyone). They only look: they cannot change it, it does not go
--     in their Calendar, and they are never sent the booking references,
--     seats, costs, notes, phone numbers, web addresses or documents.
--     EVERY TRIP ALREADY THERE STAYS AS PRIVATE AS IT IS until whoever made
--     it switches this on.
--  3. Games: the Five Crowns score sheet, for 2 to 7 players. The players
--     with a sign-in see it on their own phones; others are just names on it.
--  4. Backgammon with someone: a match can be to 11 points as well.
--
-- No new table, so the backup scripts are unchanged. Safe to run more than
-- once. Run steps 81 to 84 first (they have been).
-- ============================================================


-- ---------- 1. Wishlist priorities ----------
alter table wishes add column if not exists priority smallint;
alter table wishes drop constraint if exists wishes_priority_check;
alter table wishes add constraint wishes_priority_check check (priority between 1 and 3);
comment on column wishes.priority is '1 high, 2 medium, 3 low; empty for none.';


-- ---------- 2. Trips everyone can look at ----------
alter table trips add column if not exists everyone boolean not null default false;
comment on column trips.everyone is
  'Everyone who signs in can look at this trip, through open_trips(). Off unless whoever made it says so.';

-- The trips of other people that are open to everyone and not already shared
-- with you, with only what is all right to show. The tables' own rules are
-- unchanged: this is the only way to see them.
create or replace function open_trips()
returns jsonb language sql security definer stable set search_path = public as $$
  with t as (
    select * from trips where auth.uid() is not null and everyone and not may_see_trip(id))
  select jsonb_build_object(
    'trips', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'owner_id', owner_id, 'name', name,
        'who', who, 'created_at', created_at) order by id) from t), '[]'::jsonb),
    'legs', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'trip_id', l.trip_id, 'how', l.how,
        'from_place', l.from_place, 'from_lat', l.from_lat, 'from_lng', l.from_lng,
        'to_place', l.to_place, 'to_lat', l.to_lat, 'to_lng', l.to_lng, 'stops', l.stops,
        'dep_local', l.dep_local, 'dep_tz', l.dep_tz, 'arr_local', l.arr_local, 'arr_tz', l.arr_tz,
        'starts_at', l.starts_at, 'ends_at', l.ends_at, 'done', l.done) order by l.id)
        from trip_legs l join t on t.id = l.trip_id), '[]'::jsonb),
    'stays', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'trip_id', s.trip_id, 'kind', s.kind,
        'place', s.place, 'address', s.address, 'lat', s.lat, 'lng', s.lng, 'tz', s.tz,
        'in_local', s.in_local, 'out_local', s.out_local, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
        'done', s.done) order by s.id)
        from trip_stays s join t on t.id = s.trip_id), '[]'::jsonb),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'trip_id', p.trip_id, 'what', p.what,
        'day', p.day, 'from_time', p.from_time, 'to_time', p.to_time, 'tz', p.tz,
        'starts_at', p.starts_at, 'ends_at', p.ends_at, 'place', p.place, 'address', p.address,
        'lat', p.lat, 'lng', p.lng, 'done', p.done) order by p.id)
        from trip_plans p join t on t.id = p.trip_id), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('stay_id', r.stay_id, 'user_id', r.user_id,
        'stars', r.stars, 'again', r.again, 'updated_at', r.updated_at) order by r.id)
        from trip_stay_reviews r join trip_stays s on s.id = r.stay_id join t on t.id = s.trip_id), '[]'::jsonb));
$$;

revoke all on function open_trips() from public, anon;
grant execute on function open_trips() to authenticated;


-- ---------- 3. Five Crowns ----------
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.games'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) ilike '%kind%'
  loop
    execute format('alter table public.games drop constraint %I', c);
  end loop;
end $$;
alter table games add constraint games_kind_check
  check (kind in ('lockkeeper', 'pounds', 'cargo', 'backgammon', 'fivecrowns'));

-- Real cards on the table, the scores in the app. games.board holds:
-- players ({id, name}, in the order they sit; id empty for someone with no
-- sign-in), rounds ({p: everyone's points, o: which of them went out}), up to
-- 11 of them, place and notes. Everyone with a sign-in who is playing has a
-- row in game_players as well, so the usual rules let them see it.
--
-- turn_told is set high, so the reminders never announce a turn: there is no
-- one person's turn.
create or replace function new_crowns(players jsonb, place text default null, notes text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  g    bigint;
  n    int;
  ids  uuid[];
  list jsonb;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  if jsonb_typeof(players) is distinct from 'array' then
    raise exception 'Say who is playing';
  end if;
  n := jsonb_array_length(players);
  if n < 2 or n > 7 then
    raise exception 'Five Crowns is for 2 to 7 players';
  end if;
  if exists (select 1 from jsonb_array_elements(players) x
              where char_length(trim(coalesce(x->>'name', ''))) not between 1 and 60) then
    raise exception 'Every player needs a name';
  end if;
  select array_agg((x->>'id')::uuid) into ids from jsonb_array_elements(players) x where x->>'id' is not null;
  if ids is null or not (auth.uid() = any(ids)) then
    raise exception 'You need to be one of the players';
  end if;
  if (select count(distinct i) from unnest(ids) i) <> array_length(ids, 1) then
    raise exception 'Someone is in the list twice';
  end if;
  if (select count(*) from profiles where id = any(ids)) <> array_length(ids, 1) then
    raise exception 'There is nobody with that sign-in';
  end if;
  select jsonb_agg(jsonb_build_object('id', x->>'id', 'name', trim(x->>'name')) order by o) into list
    from jsonb_array_elements(players) with ordinality e(x, o);
  insert into games (kind, created_by, turn_told, board)
    values ('fivecrowns', auth.uid(), 1000000, jsonb_build_object('players', list, 'rounds', '[]'::jsonb,
      'place', left(trim(coalesce(place, '')), 60), 'notes', left(trim(coalesce(notes, '')), 120)))
    returning id into g;
  insert into game_players (game_id, user_id, seat)
    select g, (x->>'id')::uuid, (o - 1)::int from jsonb_array_elements(players) with ordinality e(x, o)
     where x->>'id' is not null;
  return g;
end $$;

-- A round's scores (r: 0 is Threes, 10 is Kings), the next one or one already
-- in, to put it right. Whoever went out scores 0. The 11th ends the game.
create or replace function crowns_round(g bigint, r int, pts int[], went_out int)
returns text language plpgsql security definer set search_path = public as $$
declare
  gm   games%rowtype;
  n    int;
  have int;
  one  jsonb;
begin
  select * into gm from games where id = g for update;
  if not found or not in_game(g) or gm.kind <> 'fivecrowns' then
    raise exception 'That game is not yours';
  end if;
  n := jsonb_array_length(gm.board->'players');
  have := jsonb_array_length(gm.board->'rounds');
  if r is null or r < 0 or r > 10 or r > have or (r = have and gm.status <> 'playing') then
    raise exception 'That is not the next round';
  end if;
  if coalesce(array_length(pts, 1), 0) <> n
     or exists (select 1 from unnest(pts) x where x is null or x < 0 or x > 999) then
    raise exception 'Everyone needs a score';
  end if;
  if went_out is null or went_out < 0 or went_out >= n or pts[went_out + 1] <> 0 then
    raise exception 'Whoever went out scores 0';
  end if;
  one := jsonb_build_object('p', to_jsonb(pts), 'o', went_out);
  update games
     set board = jsonb_set(board, '{rounds}', case when r = have then board->'rounds' || jsonb_build_array(one)
                                                   else jsonb_set(board->'rounds', array[r::text], one) end),
         turn_no = greatest(turn_no, r + 2),
         status = case when r = 10 then 'ended' else status end,
         ended_at = case when r = 10 and status = 'playing' then now() else ended_at end,
         end_reason = case when r = 10 and status = 'playing' then 'Eleven rounds' else end_reason end,
         updated_at = now()
   where id = g;
  return case when r = 10 then 'ended' else 'saved' end;
end $$;

-- Where it was played, and a note, at any time.
create or replace function crowns_note(g bigint, place text, notes text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update games
     set board = board || jsonb_build_object('place', left(trim(coalesce(crowns_note.place, '')), 60),
                                             'notes', left(trim(coalesce(crowns_note.notes, '')), 120)),
         updated_at = now()
   where id = g and kind = 'fivecrowns' and in_game(g);
  if not found then
    raise exception 'That game is not yours';
  end if;
end $$;

revoke all on function new_crowns(jsonb, text, text)          from public, anon;
revoke all on function crowns_round(bigint, int, int[], int)  from public, anon;
revoke all on function crowns_note(bigint, text, text)        from public, anon;
grant execute on function new_crowns(jsonb, text, text)         to authenticated;
grant execute on function crowns_round(bigint, int, int[], int) to authenticated;
grant execute on function crowns_note(bigint, text, text)       to authenticated;


-- ---------- 4. Backgammon: a match to 11 points ----------
-- Step 69's function, with 11 allowed for Backgammon and nothing else changed.
create or replace function set_match(g bigint, m jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  gm   games;
  f    games;
  n    int;
  fid  bigint;
  want jsonb;
begin
  select * into gm from games where id = g;
  if not found or gm.created_by is distinct from auth.uid() then
    raise exception 'Only whoever started a game can say which match it is in';
  end if;
  if jsonb_typeof(m) is distinct from 'object' or jsonb_typeof(m->'of') is distinct from 'number'
     or not ((m->>'of') in ('3', '5', '7') or (gm.kind = 'backgammon' and (m->>'of') = '11')) then
    raise exception 'A match is best of 3, 5 or 7';
  end if;
  n := (m->>'of')::int;
  if m ? 'first' and jsonb_typeof(m->'first') is distinct from 'null' then
    if jsonb_typeof(m->'first') is distinct from 'number' then
      raise exception 'That is not a game';
    end if;
    fid := (m->>'first')::bigint;
  else
    fid := g;
  end if;
  want := jsonb_build_object('of', n, 'first', fid);
  if gm.match = want then
    return;
  end if;
  if gm.match <> '{}'::jsonb then
    raise exception 'This game is already part of a match';
  end if;
  if fid <> g then
    select * into f from games where id = fid;
    if not found or fid > g or f.kind <> gm.kind
       or (select array_agg(user_id order by user_id) from game_players where game_id = fid)
          is distinct from
          (select array_agg(user_id order by user_id) from game_players where game_id = g) then
      raise exception 'That match is not between the same players';
    end if;
    if f.match <> '{}'::jsonb and (f.match->>'first' is distinct from fid::text
                                   or f.match->>'of' is distinct from n::text) then
      raise exception 'That is not the start of a best of %', n;
    end if;
  end if;
  update games set match = want, updated_at = now() where id = g;
end $$;

revoke all on function set_match(bigint, jsonb) from public, anon;
grant execute on function set_match(bigint, jsonb) to authenticated;


-- ---------- Check it took ----------
-- You should see 4 lines, each with a tick in "ok".
select 'Wishlist priorities' as what,
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'wishes' and column_name = 'priority')
            then '✓' else '✗' end as "ok"
union all
select 'trips everyone can look at',
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'trips' and column_name = 'everyone')
             and has_function_privilege('authenticated', 'open_trips()', 'EXECUTE')
             and not has_function_privilege('anon', 'open_trips()', 'EXECUTE')
            then '✓' else '✗' end
union all
select 'Five Crowns',
       case when (select count(*) from pg_proc where proname in ('new_crowns', 'crowns_round', 'crowns_note')) = 3
             and exists (select 1 from pg_constraint where conrelid = 'public.games'::regclass
                          and conname = 'games_kind_check' and pg_get_constraintdef(oid) like '%fivecrowns%')
            then '✓' else '✗' end
union all
select 'Backgammon matches to 11',
       case when exists (select 1 from pg_proc where proname = 'set_match' and prosrc like '%''11''%') then '✓' else '✗' end;
