-- ============================================================
-- Contacts database - Step 74: Backgammon in MY Games (ML466)
--
-- Backgammon for two people, each on their own phone: the real game,
-- with 15 counters each, two dice, the bar, bearing off, gammons and
-- backgammons, and the doubling cube. (A game against the app is kept
-- on the phone, and needs nothing here.)
--
-- It uses the same tables as Loxx, Pounds and Cargo: one more kind of
-- game is allowed, and the game is kept in the board column (step 73),
-- which both players see: where the counters are, the dice, the cube.
-- The functions below roll the dice, and check every move against the
-- rules before it is saved: whose turn it is, that each counter can
-- move by the number used, and that as many of the numbers as can be
-- played are played (the higher, if only one can be). Stop game,
-- Clear it away and matches are Loxx's own, and work for any game.
--
-- No new table, so the backup scripts are unchanged. Nothing Loxx,
-- Pounds or Cargo uses is changed. Safe to run more than once.
-- ============================================================



-- ---------- Backgammon is a kind of game ----------
-- Step 73 allowed Loxx ('lockkeeper'), Pounds and Cargo. The old rule is
-- found by what it says rather than by its name, taken off, and put back
-- with Backgammon in it.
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
  check (kind in ('lockkeeper', 'pounds', 'cargo', 'backgammon'));

comment on column games.board is
  'Cargo: the letters on the board, the bag, the last move and every move. Backgammon: the counters (pts, as seat 0 counts the points: plus for seat 0''s, minus for seat 1''s; bar; off), the dice, the cube (cube, owner, cubeon, crawford, offer), the opening roll (open), the last move (last) and the result (win).';



-- ---------- Helpers (for the functions below, not for the app) ----------
-- A game's counters as one player sees them: 52 numbers. 1 to 26 are
-- that player's own: [1] borne off, [p + 1] on their point p (1 to 24,
-- 24 the farthest from home), [26] on the bar. 27 to 52 are the other
-- player's, counted the same way from their side: [27] borne off,
-- [27 + q] on their point q, [52] on the bar. Your point t is their 25 - t.
create or replace function bg_side(bd jsonb, seat int)
returns int[] language plpgsql immutable set search_path = public as $$
declare
  x int[] := array_fill(0, array[52]);
  i int;
  v int;
begin
  for i in 0 .. 23 loop
    v := coalesce((bd->'pts'->>i)::int, 0);
    if v > 0 then          -- seat 0's, on seat 0's point i + 1
      if seat = 0 then x[i + 2] := v; else x[28 + i] := v; end if;
    elsif v < 0 then       -- seat 1's, on seat 1's point 24 - i
      if seat = 1 then x[25 - i] := -v; else x[51 - i] := -v; end if;
    end if;
  end loop;
  x[1]  := coalesce((bd->'off'->>seat)::int, 0);
  x[26] := coalesce((bd->'bar'->>seat)::int, 0);
  x[27] := coalesce((bd->'off'->>(1 - seat))::int, 0);
  x[52] := coalesce((bd->'bar'->>(1 - seat))::int, 0);
  return x;
end $$;

-- And back: the counters put into the board, as seat 0 counts them.
create or replace function bg_put(bd jsonb, x int[], seat int)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  pts jsonb := '[]'::jsonb;
  i int;
begin
  for i in 0 .. 23 loop
    pts := pts || to_jsonb(case when seat = 0 then x[i + 2] - x[51 - i] else x[28 + i] - x[25 - i] end);
  end loop;
  return bd || jsonb_build_object(
    'pts', pts,
    'bar', case when seat = 0 then jsonb_build_array(x[26], x[52]) else jsonb_build_array(x[52], x[26]) end,
    'off', case when seat = 0 then jsonb_build_array(x[1], x[27]) else jsonb_build_array(x[27], x[1]) end);
end $$;

-- One counter moved d from point f (25: the bar), or null if it can't
-- go: anything on the bar comes in first; a point with two or more of the
-- other's is shut; one of theirs alone is hit, onto their bar; and a
-- counter is borne off only once all 15 are home, exactly, or from the
-- highest point with a higher number.
create or replace function bg_step(x int[], f int, d int)
returns int[] language plpgsql immutable set search_path = public as $$
declare
  t int := f - d;
  p int;
begin
  if f < 1 or f > 25 or d < 1 or d > 6 or x[f + 1] < 1 then
    return null;
  end if;
  if x[26] > 0 and f <> 25 then
    return null;
  end if;
  if t >= 1 then
    if x[52 - t] >= 2 then
      return null;
    end if;
  else
    for p in 7 .. 25 loop
      if x[p + 1] > 0 then
        return null;
      end if;
    end loop;
    if t < 0 then
      for p in f + 1 .. 6 loop
        if x[p + 1] > 0 then
          return null;
        end if;
      end loop;
    end if;
    t := 0;
  end if;
  x[f + 1] := x[f + 1] - 1;
  x[t + 1] := x[t + 1] + 1;
  if t >= 1 and x[52 - t] = 1 then
    x[52 - t] := 0;
    x[52] := x[52] + 1;
  end if;
  return x;
end $$;

-- The most of these numbers that can be played, from here.
create or replace function bg_most(x int[], dice int[])
returns int language plpgsql immutable set search_path = public as $$
declare
  n int := coalesce(array_length(dice, 1), 0);
  best int := 0;
  tried int[] := '{}';
  rest int[];
  y int[];
  r int;
  i int;
  f int;
begin
  if n = 0 then
    return 0;
  end if;
  for i in 1 .. n loop
    continue when dice[i] = any(tried);
    tried := tried || dice[i];
    rest := dice[1:i - 1] || dice[i + 1:n];
    for f in reverse 25 .. 1 loop
      continue when x[f + 1] < 1;
      y := bg_step(x, f, dice[i]);
      continue when y is null;
      r := 1 + bg_most(y, rest);
      if r > best then
        best := r;
        if best = n then
          return best;
        end if;
      end if;
    end loop;
  end loop;
  return best;
end $$;

-- A die.
create or replace function bg_die()
returns int language sql volatile set search_path = public as $$
  select 1 + floor(random() * 6)::int;
$$;

-- Is it your turn in this game of Backgammon? Locks the game until the
-- move is saved. Answers 'ok', 'moved' (the turn has passed on) or 'ended'.
create or replace function bg_turn(g bigint, at_turn int)
returns text language plpgsql security definer set search_path = public as $$
declare
  gm games%rowtype;
begin
  select * into gm from games where id = g for update;
  if not found or not in_game(g) then
    raise exception 'That game is not yours';
  end if;
  if gm.kind <> 'backgammon' then
    raise exception 'That is not a game of Backgammon';
  end if;
  if gm.status <> 'playing' then
    return 'ended';
  end if;
  if at_turn is distinct from gm.turn_no then
    return 'moved';
  end if;
  if not exists (select 1 from game_players
                  where game_id = g and user_id = auth.uid() and seat = gm.turn) then
    raise exception 'It is not your turn';
  end if;
  return 'ok';
end $$;

-- The end of a game: who won, how many points (the cube counted) and how
-- (1 a single, 2 a gammon, 3 a backgammon, 0 a double dropped).
create or replace function bg_finish(g bigint, win_seat int, pts int, how int, why text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update game_players
     set sheet = sheet || jsonb_build_object('score', pts, 'how', how), updated_at = now()
   where game_id = g and seat = win_seat;
  update games
     set board = board || jsonb_build_object('dice', null, 'offer', null,
                   'win', jsonb_build_object('seat', win_seat, 'pts', pts, 'kind', how)),
         status = 'ended', ended_at = now(), end_reason = why, updated_at = now()
   where id = g;
end $$;



-- ---------- Starting a game ----------
-- players: the two of you, you included. cube: playing with the doubling
-- cube. crawford: no doubling in this game (the match's Crawford game).
-- Each of you rolls one die, again if they match: the higher goes first,
-- playing those two numbers.
create or replace function new_backgammon(players uuid[], cube boolean default true,
                                          crawford boolean default false)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  g bigint;
  n int := coalesce(array_length(players, 1), 0);
  d0 int;
  d1 int;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  if not (auth.uid() = any(players)) then
    raise exception 'You need to be one of the players';
  end if;
  if n <> 2 then
    raise exception 'Backgammon is for 2 players';
  end if;
  if players[1] = players[2] then
    raise exception 'Someone is in the list twice';
  end if;
  if (select count(*) from profiles where id = any(players)) <> 2 then
    raise exception 'There is nobody with that sign-in';
  end if;
  loop
    d0 := bg_die();
    d1 := bg_die();
    exit when d0 <> d1;
  end loop;
  insert into games (kind, created_by, turn, board)
    values ('backgammon', auth.uid(), case when d0 > d1 then 0 else 1 end,
            jsonb_build_object(
              'pts', '[-2,0,0,0,0,5, 0,3,0,0,0,-5, 5,0,0,0,-3,0, -5,0,0,0,0,2]'::jsonb,
              'bar', '[0,0]'::jsonb, 'off', '[0,0]'::jsonb,
              'dice', jsonb_build_array(d0, d1), 'open', jsonb_build_array(d0, d1),
              'cube', 1, 'owner', null, 'offer', null,
              'cubeon', coalesce(cube, true),
              'crawford', coalesce(crawford, false) and coalesce(cube, true),
              'last', null))
    returning id into g;
  insert into game_players (game_id, user_id, seat, sheet)
    values (g, players[1], 0, jsonb_build_object('score', 0)),
           (g, players[2], 1, jsonb_build_object('score', 0));
  return g;
end $$;


-- ---------- Rolling ----------
-- Answers 'ok', 'moved' or 'ended'.
create or replace function bg_roll(g bigint, at_turn int)
returns text language plpgsql security definer set search_path = public as $$
declare
  st text;
  bd jsonb;
begin
  st := bg_turn(g, at_turn);
  if st <> 'ok' then
    return st;
  end if;
  select board into bd from games where id = g;
  if jsonb_typeof(bd->'offer') = 'number' then
    raise exception 'Take or drop the double first';
  end if;
  if jsonb_typeof(bd->'dice') = 'array' then
    raise exception 'You have rolled already';
  end if;
  update games set board = board || jsonb_build_object('dice', jsonb_build_array(bg_die(), bg_die())),
                   updated_at = now()
   where id = g;
  return 'ok';
end $$;


-- ---------- Moving ----------
-- m: each counter moved, in order, as [the point it moves from (25: the
-- bar), the number used], counted from your side. Empty when no number
-- can be played. Answers 'next', 'ended' or 'moved'.
create or replace function bg_move(g bigint, at_turn int, m jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare
  st text;
  gm games%rowtype;
  bd jsonb;
  seat int;
  dice int[];
  all_dice int[];
  left_dice int[];
  x int[];
  x0 int[];
  y int[];
  s jsonb;
  f int;
  d int;
  i int;
  t int;
  n int;
  hi int;
  done jsonb := '[]'::jsonb;
  how int;
  cube int;
begin
  st := bg_turn(g, at_turn);
  if st <> 'ok' then
    return st;
  end if;
  select * into gm from games where id = g;
  bd := gm.board;
  seat := gm.turn;
  if jsonb_typeof(bd->'offer') = 'number' then
    raise exception 'Take or drop the double first';
  end if;
  if jsonb_typeof(bd->'dice') is distinct from 'array' then
    raise exception 'Roll first';
  end if;
  dice := array[(bd->'dice'->>0)::int, (bd->'dice'->>1)::int];
  all_dice := case when dice[1] = dice[2] then array[dice[1], dice[1], dice[1], dice[1]] else dice end;
  left_dice := all_dice;
  if jsonb_typeof(m) is distinct from 'array' or jsonb_array_length(m) > 4 then
    raise exception 'That is not a move';
  end if;
  x := bg_side(bd, seat);
  x0 := x;
  for s in select * from jsonb_array_elements(m) loop
    if jsonb_typeof(s) is distinct from 'array' or jsonb_array_length(s) <> 2
       or (s->>0) !~ '^([1-9]|1[0-9]|2[0-5])$' or (s->>1) !~ '^[1-6]$' then
      raise exception 'That is not a move';
    end if;
    f := (s->>0)::int;
    d := (s->>1)::int;
    i := array_position(left_dice, d);
    if i is null then
      raise exception 'There is no % left to play', d;
    end if;
    y := bg_step(x, f, d);
    if y is null then
      raise exception 'That counter cannot move % from there', d;
    end if;
    t := greatest(f - d, 0);
    done := done || jsonb_build_array(jsonb_build_array(f, t, t >= 1 and x[52 - t] = 1));
    x := y;
    left_dice := left_dice[1:i - 1] || left_dice[i + 1:coalesce(array_length(left_dice, 1), 0)];
  end loop;
  n := jsonb_array_length(m);
  -- As many of the numbers as can be played must be.
  if n < array_length(all_dice, 1) and x[1] < 15 and n < bg_most(x0, all_dice) then
    raise exception 'Play as many of your numbers as you can';
  end if;
  -- If only one can be played, it must be the higher, if that one can be.
  if n = 1 and dice[1] <> dice[2] then
    hi := greatest(dice[1], dice[2]);
    if (m->0->>1)::int <> hi then
      for f in 1 .. 25 loop
        if x0[f + 1] > 0 and bg_step(x0, f, hi) is not null then
          raise exception 'Only one number can be played, so it must be the higher';
        end if;
      end loop;
    end if;
  end if;

  bd := bg_put(bd, x, seat) || jsonb_build_object('dice', null,
          'last', jsonb_build_object('k', 'move', 'seat', seat, 'd', jsonb_build_array(dice[1], dice[2]), 'm', done));
  update games set board = bd, updated_at = now() where id = g;
  update game_players set done_turn = greatest(done_turn, at_turn), updated_at = now()
   where game_id = g and user_id = auth.uid();

  -- All 15 off: the game is won.
  if x[1] = 15 then
    how := case when x[27] > 0 then 1
                when x[52] > 0 or x[46] + x[47] + x[48] + x[49] + x[50] + x[51] > 0 then 3
                else 2 end;
    cube := coalesce((bd->>'cube')::int, 1);
    perform bg_finish(g, seat, how * cube, how, 'Borne off');
    return 'ended';
  end if;
  update games set turn = 1 - seat, turn_no = turn_no + 1, updated_at = now() where id = g;
  return 'next';
end $$;


-- ---------- The doubling cube ----------
-- Before rolling, whoever has the cube (or anyone, while it is in the
-- middle) may double. The other then takes (the cube is theirs, at twice
-- the value) or drops (and loses the game at its value before). Not in a
-- game without the cube, nor in a match's Crawford game, nor past 64.
create or replace function bg_double(g bigint, at_turn int)
returns text language plpgsql security definer set search_path = public as $$
declare
  st text;
  gm games%rowtype;
  bd jsonb;
  cube int;
begin
  st := bg_turn(g, at_turn);
  if st <> 'ok' then
    return st;
  end if;
  select * into gm from games where id = g;
  bd := gm.board;
  cube := coalesce((bd->>'cube')::int, 1);
  if (bd->>'cubeon')::boolean is not true then
    raise exception 'This game is played without the doubling cube';
  end if;
  if (bd->>'crawford')::boolean is true then
    raise exception 'No doubling in the Crawford game';
  end if;
  if jsonb_typeof(bd->'dice') = 'array' then
    raise exception 'Double before you roll';
  end if;
  if jsonb_typeof(bd->'offer') = 'number' then
    raise exception 'There is a double waiting for an answer';
  end if;
  if jsonb_typeof(bd->'owner') = 'number' and (bd->>'owner')::int <> gm.turn then
    raise exception 'The cube is not yours to double';
  end if;
  if cube >= 64 then
    raise exception 'The cube is at 64 already';
  end if;
  update games
     set board = board || jsonb_build_object('offer', gm.turn,
                   'last', jsonb_build_object('k', 'double', 'seat', gm.turn, 'v', cube * 2)),
         turn = 1 - gm.turn, turn_no = turn_no + 1, updated_at = now()
   where id = g;
  return 'next';
end $$;

create or replace function bg_take(g bigint, at_turn int)
returns text language plpgsql security definer set search_path = public as $$
declare
  st text;
  gm games%rowtype;
  cube int;
begin
  st := bg_turn(g, at_turn);
  if st <> 'ok' then
    return st;
  end if;
  select * into gm from games where id = g;
  if (gm.board->>'offer') is distinct from (1 - gm.turn)::text then
    raise exception 'There is no double to answer';
  end if;
  cube := coalesce((gm.board->>'cube')::int, 1) * 2;
  update games
     set board = board || jsonb_build_object('cube', cube, 'owner', gm.turn, 'offer', null,
                   'last', jsonb_build_object('k', 'take', 'seat', gm.turn, 'v', cube)),
         turn = 1 - gm.turn, turn_no = turn_no + 1, updated_at = now()
   where id = g;
  return 'next';
end $$;

create or replace function bg_drop(g bigint, at_turn int)
returns text language plpgsql security definer set search_path = public as $$
declare
  st text;
  gm games%rowtype;
begin
  st := bg_turn(g, at_turn);
  if st <> 'ok' then
    return st;
  end if;
  select * into gm from games where id = g;
  if (gm.board->>'offer') is distinct from (1 - gm.turn)::text then
    raise exception 'There is no double to answer';
  end if;
  update games
     set board = board || jsonb_build_object('last', jsonb_build_object('k', 'drop', 'seat', gm.turn))
   where id = g;
  perform bg_finish(g, 1 - gm.turn, coalesce((gm.board->>'cube')::int, 1), 0, 'Dropped');
  return 'ended';
end $$;



-- ---------- Who may use them ----------
-- The helpers only through the functions above; those for signed-in people.
revoke all on function bg_side(jsonb, int) from public, anon, authenticated;
revoke all on function bg_put(jsonb, int[], int) from public, anon, authenticated;
revoke all on function bg_step(int[], int, int) from public, anon, authenticated;
revoke all on function bg_most(int[], int[]) from public, anon, authenticated;
revoke all on function bg_die() from public, anon, authenticated;
revoke all on function bg_turn(bigint, int) from public, anon, authenticated;
revoke all on function bg_finish(bigint, int, int, int, text) from public, anon, authenticated;
revoke all on function new_backgammon(uuid[], boolean, boolean) from public, anon;
revoke all on function bg_roll(bigint, int) from public, anon;
revoke all on function bg_move(bigint, int, jsonb) from public, anon;
revoke all on function bg_double(bigint, int) from public, anon;
revoke all on function bg_take(bigint, int) from public, anon;
revoke all on function bg_drop(bigint, int) from public, anon;
grant execute on function new_backgammon(uuid[], boolean, boolean) to authenticated;
grant execute on function bg_roll(bigint, int) to authenticated;
grant execute on function bg_move(bigint, int, jsonb) to authenticated;
grant execute on function bg_double(bigint, int) to authenticated;
grant execute on function bg_take(bigint, int) to authenticated;
grant execute on function bg_drop(bigint, int) to authenticated;



-- ---------- Check it took ----------
-- You should see 7 lines, each with a tick in "ok": games kind allows
-- backgammon, then six functions.
select 'games kind allows backgammon' as "what", '✓' as "ok"
  from pg_constraint
 where conrelid = 'public.games'::regclass and conname = 'games_kind_check'
   and pg_get_constraintdef(oid) ilike '%backgammon%'
union all
select 'function ' || routine_name::text, '✓' from information_schema.routines
 where routine_schema = 'public'
   and routine_name in ('new_backgammon', 'bg_roll', 'bg_move', 'bg_double', 'bg_take', 'bg_drop');
