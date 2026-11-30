-- ============================================================
-- Contacts database - Step 72: a credit card's number, locked (ML437)
--
-- A credit card account in Settings > Finances can hold the card's
-- number and expiry date. Both are locked on the phone, with a card
-- password that is never sent or saved anywhere, before they are
-- saved: this database only ever holds them scrambled, which is no
-- use to anyone without that password (or the recovery code made
-- with it). Only the last 4 digits are kept plain, so the cards can
-- be told apart without unlocking them.
--
-- card_lock holds the scrambled number and expiry, and the card key
-- locked twice: once with the card password and once with the
-- recovery code. Plain JSON the app reads; nothing here can open it.
--
-- Anyone who can see an account already sees these too; only its
-- owner can change them, the same as its name. No new rules needed.
--
-- New columns, not a new table, so the backup scripts are unchanged:
-- they already take every column of accounts.
-- Safe to run more than once.
-- ============================================================



-- ---------- The card ----------
alter table accounts add column if not exists card_last4 text;
alter table accounts add column if not exists card_lock  jsonb;

comment on column accounts.card_last4 is
  'The last 4 digits of a credit card, so the cards can be told apart (ML437).';
comment on column accounts.card_lock is
  'The card number and expiry date, scrambled on the phone with the card password (ML437). Nothing here can open it.';



-- ---------- Check it took ----------
-- You should see 2 lines, each with a tick in "ok": accounts card_last4
-- and accounts card_lock.
select 'accounts ' || column_name::text as "what", '✓' as "ok"
from information_schema.columns
where table_schema = 'public' and table_name = 'accounts'
  and column_name in ('card_last4', 'card_lock')
order by column_name;
