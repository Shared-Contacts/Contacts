-- ============================================================
-- Contacts database - Step 71: repeating Diary entries (ML433)
--
-- An appointment or to-do can repeat every so many days, weeks, months
-- or years: on chosen days of the week, on a date or on a day of the
-- month (the 6th, the first Tuesday, the last Friday), leaving some
-- months out, until an end date, with single dates skipped. The rule
-- goes in one new column, rpt. It also holds which dates have been
-- ticked off (or marked missed or cancelled), and the next reminder
-- times, which the reminder sender (send-reminders) moves along after
-- each one it sends.
--
-- The old repeat_every column stays as it is. An entry with no rpt
-- still repeats the old way, and the app reads it as the matching rule.
--
-- A new column, not a new table, so the backup scripts are unchanged:
-- they already take every column of items.
-- Safe to run more than once.
-- ============================================================



-- ---------- The repeat rule ----------
alter table items add column if not exists rpt jsonb;

comment on column items.rpt is
  'How a Diary entry repeats (ML433): every, unit (day, week, month, year), days, by, nth, notin, until, skip, start, time, dur, lead, cur, past, reminds. Empty for one that does not repeat.';



-- ---------- Check it took ----------
-- You should see 1 line with a tick in "ok": items rpt.
select 'items rpt' as "what", '✓' as "ok" from information_schema.columns
 where table_schema = 'public' and table_name = 'items' and column_name = 'rpt';
