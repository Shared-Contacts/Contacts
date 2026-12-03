-- ============================================================
-- Contacts database - Step 75: anyone who played a game can delete it (ML473)
--
-- Until now only whoever started a game could clear it away, once it had
-- ended (step 57). So a game someone else started stayed on your list for
-- good. Now anyone who played in a game can delete it once it has ended,
-- for everyone who played it, as Clear it away always did. A game still
-- going on is stopped first (Stop game), as before.
--
-- Works for every kind of game: Loxx, Pounds, Cargo and Backgammon. The
-- players and (for Cargo) the letters go with the game, as before.
--
-- No new table, so the backup scripts are unchanged. Nothing else is
-- changed. Safe to run more than once.
-- ============================================================

create or replace function delete_game(g bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from games where id = g and status = 'ended' and in_game(g);
  if not found then
    raise exception 'Only someone who played a game can delete it, once it has ended';
  end if;
end $$;

revoke all on function delete_game(bigint) from public, anon;
grant execute on function delete_game(bigint) to authenticated;


-- ---------- Check it took ----------
-- You should see 1 line, with a tick in "ok".
select 'any player can delete a finished game' as "what", '✓' as "ok"
  from pg_proc
 where proname = 'delete_game' and prosrc ilike '%in_game(g)%';
