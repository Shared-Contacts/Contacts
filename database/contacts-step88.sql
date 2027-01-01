-- ============================================================
-- Contacts database - Step 88: steps, and how many, on exercise
--
-- Two more things can be put on anything in the Exercise tile: the steps
-- you took (steps), and how many of it you did (reps), for squats,
-- press-ups and the like. Both are optional. Everything already there
-- stays as it is, and who can see it does not change.
--
-- No new table, so the backup scripts are unchanged. Safe to run more
-- than once. Run step 83 first (it has been).
-- ============================================================

alter table exercise add column if not exists steps int;
alter table exercise add column if not exists reps  int;

alter table exercise drop constraint if exists exercise_counts;
alter table exercise add constraint exercise_counts check (
      (steps is null or steps between 0 and 1000000)
  and (reps  is null or reps  between 0 and 1000000));

-- So the app sees the new columns straight away.
notify pgrst, 'reload schema';


-- ---------- Check it took ----------
-- You should see 2 lines, each with a tick in "ok".
select 'exercise can have steps' as what,
       case when exists (select 1 from information_schema.columns where table_schema = 'public'
                          and table_name = 'exercise' and column_name = 'steps')
            then '✓' else '✗' end as "ok"
union all
select 'and how many',
       case when exists (select 1 from information_schema.columns where table_schema = 'public'
                          and table_name = 'exercise' and column_name = 'reps')
             and exists (select 1 from pg_constraint where conname = 'exercise_counts')
            then '✓' else '✗' end;
