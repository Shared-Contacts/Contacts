-- ============================================================
-- Contacts database - Step 86: three more score sheets in Games: Phase 10,
-- Rummy Sevens and Six Handed Rummy (ML557 to ML559)
--
-- Real cards on the table, the scores in the app, as step 85 did for Five
-- Crowns. The players with a sign-in see the game on their own phones;
-- others are just names on it. Five Crowns itself is unchanged.
--
-- No new table, so the backup scripts are unchanged. Safe to run more than
-- once. Run step 85 first (it has been).
-- ============================================================


-- ---------- They are kinds of game ----------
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
  check (kind in ('lockkeeper', 'pounds', 'cargo', 'backgammon', 'fivecrowns',
                  'phase10', 'rummysevens', 'sixrummy'));


-- ---------- Starting one ----------
-- games.board, as for Five Crowns: players ({id, name}, in the order they sit;
-- id empty for someone with no sign-in), rounds, place and notes. A round is
-- {p: everyone's points as counted, o: which of them went out}, and for
-- Phase 10 {p, k: who completed their phase, d: who dealt}.
create or replace function new_sheet(game text, players jsonb, place text default null, notes text default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  g    bigint;
  n    int;
  most int := case game when 'phase10' then 6 when 'rummysevens' then 10 when 'sixrummy' then 10 end;
  ids  uuid[];
  list jsonb;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  if most is null then
    raise exception 'That is not a score sheet';
  end if;
  if jsonb_typeof(players) is distinct from 'array' then
    raise exception 'Say who is playing';
  end if;
  n := jsonb_array_length(players);
  if n < 2 or n > most then
    raise exception 'That game is for 2 to % players', most;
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
  -- turn_told is set high, so the reminders never announce a turn.
  insert into games (kind, created_by, turn_told, board)
    values (game, auth.uid(), 1000000, jsonb_build_object('players', list, 'rounds', '[]'::jsonb,
      'place', left(trim(coalesce(place, '')), 60), 'notes', left(trim(coalesce(notes, '')), 120)))
    returning id into g;
  insert into game_players (game_id, user_id, seat)
    select g, (x->>'id')::uuid, (o - 1)::int from jsonb_array_elements(players) with ordinality e(x, o)
     where x->>'id' is not null;
  return g;
end $$;


-- ---------- Whether a sheet is finished ----------
-- The two rummies after their last round; Phase 10 once anyone has completed
-- ten phases.
create or replace function sheet_over(kind text, board jsonb)
returns boolean language sql immutable set search_path = public as $$
  select case kind
    when 'rummysevens' then jsonb_array_length(board->'rounds') >= 7
    when 'sixrummy'    then jsonb_array_length(board->'rounds') >= 6
    when 'phase10'     then exists (
      select 1 from jsonb_array_elements(board->'rounds') r,
                    jsonb_array_elements(r->'k') with ordinality e(k, i)
       where k = 'true'::jsonb group by i having count(*) >= 10)
    else false end;
$$;

-- The rounds as they now stand, and the game ended if that finishes it. A
-- Phase 10 round put right can also mean it isn't finished after all, and
-- then it carries on. A game someone stopped stays stopped.
create or replace function sheet_keep(g bigint, want jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare
  gm   games%rowtype;
  over boolean;
  b    jsonb;
begin
  select * into gm from games where id = g;
  b := jsonb_set(gm.board, '{rounds}', want);
  over := sheet_over(gm.kind, b);
  update games
     set board = b,
         turn_no = greatest(turn_no, jsonb_array_length(want) + 1),
         status = case when gm.status = 'playing' and over then 'ended'
                       when gm.end_reason = 'All played' and not over then 'playing' else gm.status end,
         ended_at = case when gm.status = 'playing' and over then now()
                         when gm.end_reason = 'All played' and not over then null else gm.ended_at end,
         end_reason = case when gm.status = 'playing' and over then 'All played'
                           when gm.end_reason = 'All played' and not over then null else gm.end_reason end,
         updated_at = now()
   where id = g;
  return case when over then 'ended' else 'saved' end;
end $$;


-- ---------- A round's scores ----------
-- The next round (r counts from 0), or one already in, to put it right.
create or replace function sheet_round(g bigint, r int, pts int[], went_out int default null,
                                       done boolean[] default null, dealer int default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  gm   games%rowtype;
  n    int;
  have int;
  one  jsonb;
begin
  select * into gm from games where id = g for update;
  if not found or not in_game(g) or gm.kind not in ('phase10', 'rummysevens', 'sixrummy') then
    raise exception 'That game is not yours';
  end if;
  n := jsonb_array_length(gm.board->'players');
  have := jsonb_array_length(gm.board->'rounds');
  if r is null or r < 0 or r > have or r > 199 or (r = have and gm.status <> 'playing') then
    raise exception 'That is not the next round';
  end if;
  if coalesce(array_length(pts, 1), 0) <> n
     or exists (select 1 from unnest(pts) x where x is null or x < 0 or x > 999) then
    raise exception 'Everyone needs a score';
  end if;
  if gm.kind = 'phase10' then
    if exists (select 1 from unnest(pts) x where x % 5 <> 0) then
      raise exception 'Phase 10 scores go up in fives';
    end if;
    if coalesce(array_length(done, 1), 0) <> n or exists (select 1 from unnest(done) x where x is null) then
      raise exception 'Say who completed their phase';
    end if;
    if dealer is null or dealer < 0 or dealer >= n then
      raise exception 'Say who dealt';
    end if;
    one := jsonb_build_object('p', to_jsonb(pts), 'k', to_jsonb(done), 'd', dealer);
  else
    if went_out is null or went_out < 0 or went_out >= n or pts[went_out + 1] <> 0
       or (select count(*) from unnest(pts) x where x = 0) <> 1 then
      raise exception 'Whoever went out scores 0, and nobody else';
    end if;
    one := jsonb_build_object('p', to_jsonb(pts), 'o', went_out);
  end if;
  return sheet_keep(g, case when r = have then gm.board->'rounds' || jsonb_build_array(one)
                            else jsonb_set(gm.board->'rounds', array[r::text], one) end);
end $$;

-- Phase 10 goes on for as many rounds as it takes, so one put in by mistake
-- can be taken out.
create or replace function sheet_unround(g bigint, r int)
returns text language plpgsql security definer set search_path = public as $$
declare
  gm games%rowtype;
begin
  select * into gm from games where id = g for update;
  if not found or not in_game(g) or gm.kind <> 'phase10' then
    raise exception 'That game is not yours';
  end if;
  if r is null or r < 0 or r >= jsonb_array_length(gm.board->'rounds') then
    raise exception 'There is no such round';
  end if;
  return sheet_keep(g, (gm.board->'rounds') - r);
end $$;

-- Where it was played, and a note, at any time.
create or replace function sheet_note(g bigint, place text, notes text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update games
     set board = board || jsonb_build_object('place', left(trim(coalesce(sheet_note.place, '')), 60),
                                             'notes', left(trim(coalesce(sheet_note.notes, '')), 120)),
         updated_at = now()
   where id = g and kind in ('phase10', 'rummysevens', 'sixrummy') and in_game(g);
  if not found then
    raise exception 'That game is not yours';
  end if;
end $$;

revoke all on function new_sheet(text, jsonb, text, text)                     from public, anon;
revoke all on function sheet_round(bigint, int, int[], int, boolean[], int)   from public, anon;
revoke all on function sheet_unround(bigint, int)                             from public, anon;
revoke all on function sheet_note(bigint, text, text)                         from public, anon;
grant execute on function new_sheet(text, jsonb, text, text)                    to authenticated;
grant execute on function sheet_round(bigint, int, int[], int, boolean[], int)  to authenticated;
grant execute on function sheet_unround(bigint, int)                            to authenticated;
grant execute on function sheet_note(bigint, text, text)                        to authenticated;
-- Used only by the ones above: sheet_keep does not ask who is asking.
revoke all on function sheet_keep(bigint, jsonb) from public, anon, authenticated;
revoke all on function sheet_over(text, jsonb)   from public, anon, authenticated;


-- ---------- Check it took ----------
-- You should see 3 lines, each with a tick in "ok".
select 'Phase 10, Rummy Sevens and Six Handed Rummy are games' as what,
       case when exists (select 1 from pg_constraint where conrelid = 'public.games'::regclass
                          and conname = 'games_kind_check' and pg_get_constraintdef(oid) like '%phase10%'
                          and pg_get_constraintdef(oid) like '%fivecrowns%')
            then '✓' else '✗' end as "ok"
union all
select 'their scores can be put in',
       case when has_function_privilege('authenticated', 'new_sheet(text, jsonb, text, text)', 'EXECUTE')
             and has_function_privilege('authenticated', 'sheet_round(bigint, int, int[], int, boolean[], int)', 'EXECUTE')
             and has_function_privilege('authenticated', 'sheet_unround(bigint, int)', 'EXECUTE')
             and has_function_privilege('authenticated', 'sheet_note(bigint, text, text)', 'EXECUTE')
            then '✓' else '✗' end
union all
select 'only by people signed in, and only in their own games',
       case when not has_function_privilege('anon', 'new_sheet(text, jsonb, text, text)', 'EXECUTE')
             and not has_function_privilege('anon', 'sheet_round(bigint, int, int[], int, boolean[], int)', 'EXECUTE')
             and not has_function_privilege('authenticated', 'sheet_keep(bigint, jsonb)', 'EXECUTE')
            then '✓' else '✗' end;
