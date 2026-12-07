-- ============================================================
-- Contacts database - Step 77: told when it's your turn (ML497)
--
-- A notification on your phone when a game comes round to you while the
-- app is shut, the same way reminders arrive. The reminders sender
-- (send-reminders, which runs every minute) now looks at the games going
-- on as well, and tells whoever's turn it is.
--
-- games.turn_told is the turn it has told someone about, so each turn is
-- told once. The app fills it in itself when it has already said so on
-- the phone (the chime while the app is open), through game_turn_seen, so
-- the same turn doesn't arrive again as a notification.
--
-- Games going on when this is run are taken as told: nobody gets a pile
-- of notifications for turns that came round before today.
--
-- No new tables, so the backup scripts need nothing new.
-- Safe to run more than once.
-- ============================================================


-- ---------- The turn last told ----------
alter table games add column if not exists turn_told int;

comment on column games.turn_told is
  'The turn (turn_no) whoever had it has been told about, by a notification or on their phone.';

update games set turn_told = turn_no where turn_told is null and status = 'playing';


-- ---------- Already said so on the phone ----------
-- Only for a player in the game, only for the turn it is now, and only
-- once. The game's updated_at is left alone: the sender waits on it.
create or replace function game_turn_seen(g bigint, t int)
returns void language sql security definer set search_path = public as $$
  update games set turn_told = t
   where id = g and turn_no = t and coalesce(turn_told, 0) < t and in_game(g);
$$;

revoke all on function game_turn_seen(bigint, int) from public, anon;
grant execute on function game_turn_seen(bigint, int) to authenticated;


-- ---------- Check it took ----------
-- You should see 3 lines, each with a tick in "ok".
select 'the turn last told, on each game' as what,
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'games' and column_name = 'turn_told')
            then '✓' else '✗' end as "ok"
union all
select 'the app can say it has told you itself',
       case when exists (select 1 from pg_proc where proname = 'game_turn_seen') then '✓' else '✗' end
union all
select 'games going on now taken as told',
       case when not exists (select 1 from games where status = 'playing' and turn_told is null) then '✓' else '✗' end;
