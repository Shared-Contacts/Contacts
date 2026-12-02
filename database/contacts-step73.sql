-- ============================================================
-- Contacts database - Step 73: Cargo, a word game in MY Games (ML458)
--
-- Cargo is a word game for 2 to 6 people, each on their own phone:
-- seven letters each from a bag of 100, and words laid across and
-- down a board of 15 squares by 15, crossword style. Whoever's turn
-- it is plays a word, swaps letters or passes, and the turn passes on.
--
-- It uses the same tables as Loxx and Pounds (step 57): one more kind
-- of game is allowed, and each game gets a board column (the letters
-- on the board, how many are left in the bag, the last move), which
-- every player sees.
--
-- Your letters are private, so they are kept in a new table,
-- game_letters, that nobody can read directly: the bag, and each
-- player's seven. The functions below hand you your own letters only.
-- They check it is your game and your turn, that the letters you put
-- down are yours and their squares empty, then fill your letters up
-- from the bag. The phone works out the words and the score. Stop
-- game, Clear it away and matches are Loxx's own, and work for any
-- game.
--
-- A new table, so both backup scripts include game_letters from
-- 2 Dec 2026. Nothing Loxx or Pounds uses is changed.
-- Safe to run more than once.
-- ============================================================



-- ---------- Cargo is a kind of game ----------
-- Step 60 allowed Loxx ('lockkeeper') and Pounds. The old rule is found
-- by what it says rather than by its name, taken off, and put back with
-- Cargo in it.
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
  check (kind in ('lockkeeper', 'pounds', 'cargo'));



-- ---------- The board ----------
alter table games add column if not exists board jsonb not null default '{}';

comment on column games.board is
  'Cargo: the letters on the board (cells: "row,column" to the letter, small for a blank), letters left in the bag (bag), turns in a row with no word (idle), the last move (last) and every move (log).';



-- ---------- The letters: the bag, and each player's own ----------
create table if not exists game_letters (
  game_id bigint not null references games on delete cascade,
  holder  text   not null,             -- 'bag', or the player's user id
  tiles   text   not null default '',  -- capitals, and ? for a blank
  primary key (game_id, holder)
);

comment on table game_letters is
  'Cargo: the letters in the bag, and each player''s own. Never read directly: cargo_rack hands each player their own.';

-- No rules on purpose: nothing is read or changed except through the
-- functions below.
alter table game_letters enable row level security;
revoke all on game_letters from anon, authenticated;



-- ---------- Helpers (for the functions below, not for the app) ----------
-- What letters are worth. A blank (?) is worth nothing.
create or replace function cargo_value(t text)
returns int language sql immutable set search_path = public as $$
  select coalesce(sum(case c
           when 'Q' then 10 when 'Z' then 9 when 'J' then 8 when 'X' then 8
           when 'K' then 5 when 'V' then 5
           when 'H' then 4 when 'Y' then 4 when 'F' then 4 when 'W' then 4
           when 'C' then 3 when 'G' then 3 when 'M' then 3 when 'P' then 3 when 'B' then 3
           when 'U' then 2 when 'D' then 2
           when '?' then 0 else 1 end), 0)::int
    from regexp_split_to_table(coalesce(t, ''), '') c
   where c <> '';
$$;

-- The 100 letters in the bag at the start: 98 letters and 2 blanks.
create or replace function cargo_full_bag()
returns text language sql immutable set search_path = public as $$
  select repeat('E', 11) || repeat('A', 9) || repeat('I', 8) || repeat('O', 7) || repeat('U', 4)
      || repeat('S', 5)  || repeat('R', 6) || repeat('T', 6) || repeat('N', 6) || repeat('L', 5)
      || repeat('D', 4)  || repeat('C', 3) || repeat('G', 3) || repeat('M', 3) || repeat('P', 2)
      || repeat('B', 2)  || repeat('H', 2) || repeat('Y', 2) || repeat('F', 2) || repeat('W', 2)
      || 'KVJXZQ' || '??';
$$;

-- Letters in a random order.
create or replace function cargo_shuffle(t text)
returns text language sql volatile set search_path = public as $$
  select coalesce(string_agg(c, '' order by random()), '')
    from regexp_split_to_table(coalesce(t, ''), '') c
   where c <> '';
$$;

-- rack with each letter of take taken out once. Null if one isn't there.
create or replace function cargo_take(rack text, take text)
returns text language plpgsql immutable set search_path = public as $$
declare
  c text;
  i int;
begin
  foreach c in array regexp_split_to_array(coalesce(take, ''), '') loop
    continue when c = '';
    i := strpos(rack, c);
    if i = 0 then
      return null;
    end if;
    rack := overlay(rack placing '' from i for 1);
  end loop;
  return rack;
end $$;

-- Is it your turn in this game of Cargo? Locks the game until the move is
-- saved. Answers 'ok', 'moved' (the turn has passed on) or 'ended'.
create or replace function cargo_turn(g bigint, at_turn int)
returns text language plpgsql security definer set search_path = public as $$
declare
  gm games%rowtype;
begin
  select * into gm from games where id = g for update;
  if not found or not in_game(g) then
    raise exception 'That game is not yours';
  end if;
  if gm.kind <> 'cargo' then
    raise exception 'That is not a game of Cargo';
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

-- The end of a game. out_seat: whoever used their last letter, or null
-- when everyone passed (or swapped) twice in a row. Everyone's letters
-- left are taken off their score; with out_seat, they are all added to
-- that player's. Each card notes what was left (held) and its worth.
create or replace function cargo_finish(g bigint, out_seat int, why text)
returns void language plpgsql security definer set search_path = public as $$
declare
  p game_players%rowtype;
  held text;
  worth int;
  gain int := 0;
begin
  for p in select * from game_players where game_id = g order by seat loop
    select tiles into held from game_letters where game_id = g and holder = p.user_id::text;
    held := coalesce(held, '');
    worth := cargo_value(held);
    if out_seat is null or p.seat <> out_seat then
      gain := gain + worth;
      update game_players
         set sheet = sheet || jsonb_build_object(
               'score', coalesce((sheet->>'score')::int, 0) - worth, 'left', worth, 'held', held),
             updated_at = now()
       where game_id = g and user_id = p.user_id;
    end if;
  end loop;
  if out_seat is not null then
    update game_players
       set sheet = sheet || jsonb_build_object(
             'score', coalesce((sheet->>'score')::int, 0) + gain, 'out', gain),
           updated_at = now()
     where game_id = g and seat = out_seat;
  end if;
  update games set status = 'ended', ended_at = now(), end_reason = why, updated_at = now()
   where id = g;
end $$;

-- After a move: the turn passes on, or, once everyone has passed or
-- swapped twice in a row, the game ends.
create or replace function cargo_next(g bigint)
returns text language plpgsql security definer set search_path = public as $$
declare
  n int;
  idle int;
begin
  select count(*) into n from game_players where game_id = g;
  select coalesce((board->>'idle')::int, 0) into idle from games where id = g;
  if idle >= 2 * n then
    perform cargo_finish(g, null, 'Everyone passed twice');
    return 'ended';
  end if;
  update games set turn = (turn + 1) % n, turn_no = turn_no + 1, updated_at = now()
   where id = g;
  return 'next';
end $$;



-- ---------- Starting a game ----------
-- players: everyone in it, you included, in the order they play.
-- first_seat: who goes first. The bag is shaken and everyone is dealt 7.
create or replace function new_cargo(players uuid[], first_seat int default 0)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  g bigint;
  n int := coalesce(array_length(players, 1), 0);
  bag text;
  i int;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  if not (auth.uid() = any(players)) then
    raise exception 'You need to be one of the players';
  end if;
  if n < 2 or n > 6 then
    raise exception 'Cargo is for 2 to 6 players';
  end if;
  if (select count(distinct x) from unnest(players) x) <> n then
    raise exception 'Someone is in the list twice';
  end if;
  if (select count(*) from profiles where id = any(players)) <> n then
    raise exception 'There is nobody with that sign-in';
  end if;
  bag := cargo_shuffle(cargo_full_bag());
  insert into games (kind, created_by, turn, board)
    values ('cargo', auth.uid(), greatest(0, least(coalesce(first_seat, 0), n - 1)),
            jsonb_build_object('cells', '{}'::jsonb, 'bag', length(bag) - 7 * n,
                               'idle', 0, 'log', '[]'::jsonb))
    returning id into g;
  for i in 1 .. n loop
    insert into game_players (game_id, user_id, seat, sheet)
      values (g, players[i], i - 1, jsonb_build_object('score', 0));
    insert into game_letters (game_id, holder, tiles)
      values (g, players[i]::text, substr(bag, 1, 7));
    bag := substr(bag, 8);
  end loop;
  insert into game_letters (game_id, holder, tiles) values (g, 'bag', bag);
  return g;
end $$;


-- ---------- Your own letters ----------
create or replace function cargo_rack(g bigint)
returns text language sql security definer stable set search_path = public as $$
  select coalesce((select tiles from game_letters
                    where game_id = g and holder = auth.uid()::text and in_game(g)), '');
$$;


-- ---------- Playing a word ----------
-- m: {t: the letters put down, each [row, column, letter] (rows and
-- columns 0 to 14; a capital, or a small letter for a blank played as
-- that letter), s: the score, w: the words made, odd: any of them not in
-- the word list}. Answers 'next', 'ended' or 'moved'.
create or replace function cargo_play(g bigint, at_turn int, m jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare
  st text;
  gm games%rowtype;
  me game_players%rowtype;
  t jsonb := m->'t';
  x jsonb;
  r int;
  c int;
  l text;
  k text;
  cells jsonb;
  added jsonb := '{}'::jsonb;
  rs int[] := '{}';
  cs int[] := '{}';
  need text := '';
  touches boolean := false;
  rack text;
  bag text;
  pts int;
  n int;
begin
  st := cargo_turn(g, at_turn);
  if st <> 'ok' then
    return st;
  end if;
  select * into gm from games where id = g;
  select * into me from game_players where game_id = g and user_id = auth.uid();
  cells := coalesce(gm.board->'cells', '{}'::jsonb);

  if jsonb_typeof(t) is distinct from 'array' or jsonb_array_length(t) not between 1 and 7 then
    raise exception 'Put down 1 to 7 letters';
  end if;
  for x in select * from jsonb_array_elements(t) loop
    if jsonb_typeof(x) is distinct from 'array' or jsonb_array_length(x) <> 3
       or (x->>0) !~ '^([0-9]|1[0-4])$' or (x->>1) !~ '^([0-9]|1[0-4])$'
       or (x->>2) !~ '^[A-Za-z]$' then
      raise exception 'Each letter goes on a square of the board';
    end if;
    r := (x->>0)::int;
    c := (x->>1)::int;
    l := x->>2;
    k := r || ',' || c;
    if cells ? k or added ? k then
      raise exception 'That square has a letter on it already';
    end if;
    added := added || jsonb_build_object(k, l);
    rs := rs || r;
    cs := cs || c;
    need := need || case when l ~ '^[a-z]$' then '?' else l end;
    if cells ? ((r - 1) || ',' || c) or cells ? ((r + 1) || ',' || c)
       or cells ? (r || ',' || (c - 1)) or cells ? (r || ',' || (c + 1)) then
      touches := true;
    end if;
  end loop;
  if (select count(distinct v) from unnest(rs) v) > 1
     and (select count(distinct v) from unnest(cs) v) > 1 then
    raise exception 'The letters go in one line, across or down';
  end if;
  if cells = '{}'::jsonb then
    if not (added ? '7,7') then
      raise exception 'The first word goes on the middle square';
    end if;
    if jsonb_array_length(t) < 2 then
      raise exception 'A word is at least two letters';
    end if;
  elsif not touches then
    raise exception 'A word must join the letters on the board';
  end if;
  if coalesce(m->>'s', '') !~ '^[0-9]{1,4}$' then
    raise exception 'That score is not a number';
  end if;
  pts := (m->>'s')::int;
  if exists (select 1 from jsonb_array_elements(
                case when jsonb_typeof(m->'w') = 'array' then m->'w' else '[]'::jsonb end
                || case when jsonb_typeof(m->'odd') = 'array' then m->'odd' else '[]'::jsonb end) w
              where jsonb_typeof(w) <> 'string' or (w #>> '{}') !~ '^[A-Za-z]{1,15}$')
     or (jsonb_typeof(m->'w') = 'array' and jsonb_array_length(m->'w') > 8) then
    raise exception 'Words are letters only';
  end if;

  -- Your letters out, and as many back from the bag as there are.
  select tiles into rack from game_letters
   where game_id = g and holder = auth.uid()::text for update;
  rack := cargo_take(coalesce(rack, ''), need);
  if rack is null then
    raise exception 'Those letters are not all yours';
  end if;
  select tiles into bag from game_letters where game_id = g and holder = 'bag' for update;
  bag := coalesce(bag, '');
  n := least(length(need), length(bag));
  rack := rack || substr(bag, 1, n);
  bag := substr(bag, n + 1);
  update game_letters set tiles = rack where game_id = g and holder = auth.uid()::text;
  update game_letters set tiles = bag where game_id = g and holder = 'bag';

  update game_players
     set sheet = sheet || jsonb_build_object('score', coalesce((sheet->>'score')::int, 0) + pts),
         done_turn = greatest(done_turn, at_turn), updated_at = now()
   where game_id = g and user_id = auth.uid();

  update games
     set board = jsonb_build_object(
           'cells', cells || added,
           'bag',   length(bag),
           'idle',  0,
           'last',  jsonb_build_object('k', 'play', 'seat', me.seat, 'at', at_turn, 't', t, 's', pts,
                      'w',   case when jsonb_typeof(m->'w') = 'array' then m->'w' else '[]'::jsonb end,
                      'odd', case when jsonb_typeof(m->'odd') = 'array' then m->'odd' else '[]'::jsonb end),
           'log',   coalesce(board->'log', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
                      'seat', me.seat, 'k', 'play', 's', pts, 'w', coalesce(m->'w'->0, 'null'::jsonb)))),
         updated_at = now()
   where id = g;

  if rack = '' and bag = '' then
    perform cargo_finish(g, me.seat, 'Out of letters');
    return 'ended';
  end if;
  return cargo_next(g);
end $$;


-- ---------- Swapping letters ----------
-- give: the letters to put back (capitals, ? for a blank). Only while
-- there are 7 or more in the bag. Answers 'next', 'ended' or 'moved'.
create or replace function cargo_swap(g bigint, at_turn int, give text)
returns text language plpgsql security definer set search_path = public as $$
declare
  st text;
  me game_players%rowtype;
  rack text;
  bag text;
  n int;
begin
  st := cargo_turn(g, at_turn);
  if st <> 'ok' then
    return st;
  end if;
  if coalesce(give, '') !~ '^[A-Z?]{1,7}$' then
    raise exception 'Swap 1 to 7 of your letters';
  end if;
  select * into me from game_players where game_id = g and user_id = auth.uid();
  select tiles into bag from game_letters where game_id = g and holder = 'bag' for update;
  bag := coalesce(bag, '');
  if length(bag) < 7 then
    raise exception 'Fewer than 7 letters are left in the bag, so no more swapping';
  end if;
  select tiles into rack from game_letters
   where game_id = g and holder = auth.uid()::text for update;
  rack := cargo_take(coalesce(rack, ''), give);
  if rack is null then
    raise exception 'Those letters are not all yours';
  end if;
  n := length(give);
  rack := rack || substr(bag, 1, n);
  bag := cargo_shuffle(substr(bag, n + 1) || give);
  update game_letters set tiles = rack where game_id = g and holder = auth.uid()::text;
  update game_letters set tiles = bag where game_id = g and holder = 'bag';
  update game_players set done_turn = greatest(done_turn, at_turn), updated_at = now()
   where game_id = g and user_id = auth.uid();
  update games
     set board = board || jsonb_build_object(
           'idle', coalesce((board->>'idle')::int, 0) + 1,
           'last', jsonb_build_object('k', 'swap', 'seat', me.seat, 'at', at_turn, 'n', n),
           'log',  coalesce(board->'log', '[]'::jsonb)
                   || jsonb_build_array(jsonb_build_object('seat', me.seat, 'k', 'swap', 'n', n))),
         updated_at = now()
   where id = g;
  return cargo_next(g);
end $$;


-- ---------- Passing ----------
create or replace function cargo_pass(g bigint, at_turn int)
returns text language plpgsql security definer set search_path = public as $$
declare
  st text;
  me game_players%rowtype;
begin
  st := cargo_turn(g, at_turn);
  if st <> 'ok' then
    return st;
  end if;
  select * into me from game_players where game_id = g and user_id = auth.uid();
  update game_players set done_turn = greatest(done_turn, at_turn), updated_at = now()
   where game_id = g and user_id = auth.uid();
  update games
     set board = board || jsonb_build_object(
           'idle', coalesce((board->>'idle')::int, 0) + 1,
           'last', jsonb_build_object('k', 'pass', 'seat', me.seat, 'at', at_turn),
           'log',  coalesce(board->'log', '[]'::jsonb)
                   || jsonb_build_array(jsonb_build_object('seat', me.seat, 'k', 'pass'))),
         updated_at = now()
   where id = g;
  return cargo_next(g);
end $$;



-- ---------- Who may use them ----------
-- The helpers only through the functions above; those for signed-in people.
revoke all on function cargo_value(text) from public, anon, authenticated;
revoke all on function cargo_full_bag() from public, anon, authenticated;
revoke all on function cargo_shuffle(text) from public, anon, authenticated;
revoke all on function cargo_take(text, text) from public, anon, authenticated;
revoke all on function cargo_turn(bigint, int) from public, anon, authenticated;
revoke all on function cargo_finish(bigint, int, text) from public, anon, authenticated;
revoke all on function cargo_next(bigint) from public, anon, authenticated;
revoke all on function new_cargo(uuid[], int) from public, anon;
revoke all on function cargo_rack(bigint) from public, anon;
revoke all on function cargo_play(bigint, int, jsonb) from public, anon;
revoke all on function cargo_swap(bigint, int, text) from public, anon;
revoke all on function cargo_pass(bigint, int) from public, anon;
grant execute on function new_cargo(uuid[], int) to authenticated;
grant execute on function cargo_rack(bigint) to authenticated;
grant execute on function cargo_play(bigint, int, jsonb) to authenticated;
grant execute on function cargo_swap(bigint, int, text) to authenticated;
grant execute on function cargo_pass(bigint, int) to authenticated;



-- ---------- Check it took ----------
-- You should see 8 lines, each with a tick in "ok": games kind allows
-- cargo, games board, table game_letters, then five functions.
select 'games kind allows cargo' as "what", '✓' as "ok"
  from pg_constraint
 where conrelid = 'public.games'::regclass and conname = 'games_kind_check'
   and pg_get_constraintdef(oid) ilike '%cargo%'
union all
select 'games board', '✓' from information_schema.columns
 where table_schema = 'public' and table_name = 'games' and column_name = 'board'
union all
select 'table game_letters', '✓' from information_schema.tables
 where table_schema = 'public' and table_name = 'game_letters'
union all
select 'function ' || routine_name::text, '✓' from information_schema.routines
 where routine_schema = 'public'
   and routine_name in ('new_cargo', 'cargo_rack', 'cargo_play', 'cargo_swap', 'cargo_pass');
